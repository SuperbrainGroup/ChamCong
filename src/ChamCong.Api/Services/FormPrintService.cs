using System.Globalization;
using System.Net;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using ChamCong.Api.Data;

namespace ChamCong.Api.Services;

public class FormFieldSchema
{
    public string Key { get; set; } = "";
    public string Label { get; set; } = "";
    public string Type { get; set; } = "TEXT"; // TEXT | TEXTAREA | NUMBER | CURRENCY | DATE | SELECT | LINE_ITEMS
    public bool Required { get; set; }
    public string? Placeholder { get; set; }
    public List<string>? Options { get; set; }
    public List<string>? Columns { get; set; }
    public bool? ShowAmount { get; set; }
    public bool IsAmountSource { get; set; }
}

public static class FormPrintService
{
    private static readonly JsonSerializerOptions JsonOpts = new()
    {
        PropertyNameCaseInsensitive = true
    };

    private static readonly CultureInfo ViCulture = new("vi-VN");

    public static List<FormFieldSchema> ParseSchema(string? schemaJson)
    {
        if (string.IsNullOrWhiteSpace(schemaJson)) return new List<FormFieldSchema>();
        try
        {
            return JsonSerializer.Deserialize<List<FormFieldSchema>>(schemaJson, JsonOpts) ?? new List<FormFieldSchema>();
        }
        catch
        {
            return new List<FormFieldSchema>();
        }
    }

    /// <summary>
    /// Tính tổng tiền phía server từ FormDataJson theo cấu hình FieldsSchemaJson (CURRENCY & LINE_ITEMS).
    /// </summary>
    public static decimal? ComputeTotalAmount(bool hasAmountField, string? schemaJson, string? formDataJson, decimal? fallbackAmount = null)
    {
        if (!hasAmountField) return null;
        var schema = ParseSchema(schemaJson);
        if (string.IsNullOrWhiteSpace(formDataJson)) return fallbackAmount;

        try
        {
            using var doc = JsonDocument.Parse(formDataJson);
            if (doc.RootElement.ValueKind != JsonValueKind.Object) return fallbackAmount;
            var root = doc.RootElement;

            var amountFields = schema.Where(f => f.IsAmountSource).ToList();
            if (amountFields.Count == 0)
            {
                amountFields = schema.Where(f =>
                    string.Equals(f.Type, "CURRENCY", StringComparison.OrdinalIgnoreCase) ||
                    (string.Equals(f.Type, "LINE_ITEMS", StringComparison.OrdinalIgnoreCase) && f.ShowAmount != false)).ToList();
            }

            decimal total = 0m;
            bool foundAny = false;
            foreach (var f in amountFields)
            {
                if (!TryGetPropertyIgnoreCase(root, f.Key, out var prop)) continue;
                if (string.Equals(f.Type, "LINE_ITEMS", StringComparison.OrdinalIgnoreCase) && prop.ValueKind == JsonValueKind.Array)
                {
                    foreach (var row in prop.EnumerateArray())
                    {
                        if (row.ValueKind != JsonValueKind.Object) continue;
                        decimal qty = TryReadDecimal(row, "qty") ?? TryReadDecimal(row, "quantity") ?? TryReadDecimal(row, "soLuong") ?? 1m;
                        decimal price = TryReadDecimal(row, "unitPrice") ?? TryReadDecimal(row, "price") ?? TryReadDecimal(row, "donGia") ?? 0m;
                        decimal? explicitAmt = TryReadDecimal(row, "amount") ?? TryReadDecimal(row, "thanhTien");
                        total += explicitAmt ?? (qty * price);
                        foundAny = true;
                    }
                }
                else
                {
                    var val = ReadElementDecimal(prop);
                    if (val.HasValue)
                    {
                        total += val.Value;
                        foundAny = true;
                    }
                }
            }

            if (foundAny) return Math.Round(total, 2, MidpointRounding.AwayFromZero);
        }
        catch
        {
            // fallback
        }

        return fallbackAmount;
    }

    /// <summary>
    /// Đọc số tiền thành chữ tiếng Việt chuẩn kế toán (VD: 1.500.000 -> "Một triệu năm trăm nghìn đồng chẵn").
    /// </summary>
    public static string NumberToVietnameseWords(decimal amount)
    {
        long n = (long)Math.Round(Math.Abs(amount), 0, MidpointRounding.AwayFromZero);
        if (n == 0) return "Không đồng";

        string[] digits = { "không", "một", "hai", "ba", "bốn", "năm", "sáu", "bảy", "tám", "chín" };
        string[] scales = { "", "nghìn", "triệu", "tỷ", "nghìn tỷ", "triệu tỷ" };

        string ReadThreeDigits(int number, bool showLeadingZero)
        {
            int hundreds = number / 100;
            int tens = (number % 100) / 10;
            int ones = number % 10;
            var parts = new List<string>();

            if (hundreds > 0 || showLeadingZero)
            {
                parts.Add($"{digits[hundreds]} trăm");
            }

            if (tens > 1)
            {
                parts.Add($"{digits[tens]} mươi");
                if (ones == 1) parts.Add("mốt");
                else if (ones == 4) parts.Add("tư");
                else if (ones == 5) parts.Add("lăm");
                else if (ones > 0) parts.Add(digits[ones]);
            }
            else if (tens == 1)
            {
                parts.Add("mười");
                if (ones == 5) parts.Add("lăm");
                else if (ones > 0) parts.Add(digits[ones]);
            }
            else if (ones > 0)
            {
                if (hundreds > 0 || showLeadingZero) parts.Add("lẻ");
                parts.Add(digits[ones]);
            }

            return string.Join(" ", parts);
        }

        var groups = new List<int>();
        long temp = n;
        while (temp > 0)
        {
            groups.Add((int)(temp % 1000));
            temp /= 1000;
        }

        var resultParts = new List<string>();
        for (int i = groups.Count - 1; i >= 0; i--)
        {
            int g = groups[i];
            if (g == 0) continue;
            bool showLeadingZero = i < groups.Count - 1;
            string groupText = ReadThreeDigits(g, showLeadingZero);
            string scale = i < scales.Length ? scales[i] : "";
            resultParts.Add(string.IsNullOrEmpty(scale) ? groupText : $"{groupText} {scale}");
        }

        string sentence = string.Join(" ", resultParts).Trim();
        if (string.IsNullOrEmpty(sentence)) return "Không đồng";
        sentence = char.ToUpper(sentence[0], ViCulture) + sentence[1..];
        string prefix = amount < 0 ? "Âm " : "";
        return $"{prefix}{sentence} đồng chẵn";
    }

    public static string FormatMoney(decimal? value)
    {
        if (!value.HasValue) return "0";
        return string.Format(ViCulture, "{0:N0}", Math.Round(value.Value, 0, MidpointRounding.AwayFromZero));
    }

    private static string HtmlEscape(string? value)
    {
        if (string.IsNullOrEmpty(value)) return "";
        return value
            .Replace("&", "&amp;")
            .Replace("<", "&lt;")
            .Replace(">", "&gt;")
            .Replace("\"", "&quot;")
            .Replace("'", "&#39;");
    }

    /// <summary>
    /// Trộn dữ liệu thật vào PrintTemplateHtml và bọc thành tài liệu HTML in chuẩn khổ A4/A5.
    /// </summary>
    public static string RenderPrintDocumentHtml(
        FormTemplate template,
        FormSubmission submission,
        Employee employee,
        Company company,
        string? departmentName,
        IReadOnlyList<FormSubmissionAttachment> attachments,
        string? logoUrl = null,
        string? companyAddress = null)
    {
        var schema = ParseSchema(template.FieldsSchemaJson);
        var values = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);

        // 1. Biến hệ thống & doanh nghiệp
        string logoHtml = !string.IsNullOrWhiteSpace(logoUrl)
            ? $"<img src=\"{HtmlEscape(logoUrl)}\" alt=\"Logo\" class=\"company-logo\" />"
            : "";

        values["logo_cong_ty"] = logoHtml;
        values["ten_cong_ty"] = HtmlEscape(company.Name);
        values["dia_chi_cong_ty"] = HtmlEscape(!string.IsNullOrWhiteSpace(companyAddress)
            ? companyAddress
            : (!string.IsNullOrWhiteSpace(company.Address) ? company.Address : company.Name));
        values["hotline_cong_ty"] = HtmlEscape(company.Hotline ?? "");
        values["hotline"] = HtmlEscape(company.Hotline ?? "");
        values["co_so"] = HtmlEscape($"{company.Name} ({company.Code})");
        values["ma_bieu_mau"] = HtmlEscape(template.FormCode);
        values["ma_phieu"] = HtmlEscape(submission.SubmissionCode);
        values["tieu_de_phieu"] = HtmlEscape(submission.Title);
        values["ngay_lap"] = submission.CreatedAt.ToString("dd/MM/yyyy");
        values["ma_qr"] = GenerateQrSvg($"FORM:{submission.SubmissionCode}", 64);

        // 2. Biến tự động từ hồ sơ nhân viên
        values["ho_ten_nv"] = HtmlEscape(employee.FullName);
        values["ma_nv"] = HtmlEscape(employee.EmployeeCode);
        values["phong_ban"] = HtmlEscape(string.IsNullOrWhiteSpace(departmentName) ? "—" : departmentName);
        values["chuc_vu"] = HtmlEscape(string.IsNullOrWhiteSpace(employee.PositionTitle) ? "Nhân viên" : employee.PositionTitle);

        // 3. Biến tiền & đính kèm
        decimal effectiveTotal = submission.TotalAmount
            ?? ComputeTotalAmount(template.HasAmountField, template.FieldsSchemaJson, submission.FormDataJson)
            ?? 0m;
        values["tong_tien"] = FormatMoney(effectiveTotal);
        values["tong_tien_bang_chu"] = HtmlEscape(NumberToVietnameseWords(effectiveTotal));
        values["danh_sach_dinh_kem"] = attachments.Count > 0
            ? HtmlEscape(string.Join(", ", attachments.Select(a => a.FileName)))
            : "Không có";

        // 4. Biến động theo FieldsSchemaJson + FormDataJson
        JsonDocument? dataDoc = null;
        try
        {
            dataDoc = JsonDocument.Parse(string.IsNullOrWhiteSpace(submission.FormDataJson) ? "{}" : submission.FormDataJson);
        }
        catch
        {
            dataDoc = null;
        }

        using (dataDoc)
        {
            var root = dataDoc != null && dataDoc.RootElement.ValueKind == JsonValueKind.Object
                ? dataDoc.RootElement
                : default;

            foreach (var field in schema)
            {
                if (string.IsNullOrWhiteSpace(field.Key)) continue;
                if (root.ValueKind != JsonValueKind.Object || !TryGetPropertyIgnoreCase(root, field.Key, out var prop))
                {
                    values[field.Key] = string.Equals(field.Type, "LINE_ITEMS", StringComparison.OrdinalIgnoreCase)
                        ? RenderLineItemsTable(field, null)
                        : "—";
                    continue;
                }

                values[field.Key] = FormatFieldValueHtml(field, prop);
            }
        }

        // Thay thế mọi thẻ {{key}}
        string bodyHtml = Regex.Replace(
            template.PrintTemplateHtml ?? "",
            @"\{\{\s*([a-zA-Z0-9_]+)\s*\}\}",
            m =>
            {
                var key = m.Groups[1].Value;
                return values.TryGetValue(key, out var val) ? val : "";
            });

        return WrapPrintShellHtml(template.PaperSize, template.Orientation, $"{template.Title} - {submission.SubmissionCode}", bodyHtml);
    }

    public static string RenderSamplePreviewHtml(
        string paperSize,
        string orientation,
        string formCode,
        string title,
        string fieldsSchemaJson,
        string printTemplateHtml,
        bool hasAmountField,
        string companyName,
        string companyCode,
        string? logoUrl = null,
        string? companyAddress = null,
        string? companyHotline = null)
    {
        var schema = ParseSchema(fieldsSchemaJson);
        var sampleData = new Dictionary<string, object?>();
        foreach (var field in schema)
        {
            var t = field.Type.ToUpperInvariant();
            if (t == "LINE_ITEMS")
            {
                sampleData[field.Key] = new[]
                {
                    new { name = "Hạng mục mẫu số 1", unit = "Bộ", qty = 2, unitPrice = 350000, note = "Minh họa" },
                    new { name = "Hạng mục mẫu số 2", unit = "Cái", qty = 1, unitPrice = 800000, note = "" }
                };
            }
            else if (t == "CURRENCY") sampleData[field.Key] = 2500000;
            else if (t == "NUMBER") sampleData[field.Key] = 5;
            else if (t == "DATE") sampleData[field.Key] = DateTime.Today.ToString("yyyy-MM-dd");
            else if (t == "SELECT") sampleData[field.Key] = field.Options?.FirstOrDefault() ?? "Lựa chọn 1";
            else sampleData[field.Key] = $"Nội dung mẫu cho {field.Label}";
        }

        string formDataJson = JsonSerializer.Serialize(sampleData);
        var tpl = new FormTemplate
        {
            FormCode = string.IsNullOrWhiteSpace(formCode) ? "FORM" : formCode,
            Title = string.IsNullOrWhiteSpace(title) ? "Biểu mẫu xem trước" : title,
            PaperSize = paperSize,
            Orientation = orientation,
            HasAmountField = hasAmountField,
            FieldsSchemaJson = fieldsSchemaJson,
            PrintTemplateHtml = printTemplateHtml
        };
        var sub = new FormSubmission
        {
            SubmissionCode = $"{tpl.FormCode}-{DateTime.Now:yyyyMM}-0001",
            Title = $"Xem trước — {tpl.Title}",
            FormDataJson = formDataJson,
            TotalAmount = ComputeTotalAmount(hasAmountField, fieldsSchemaJson, formDataJson, 1500000m),
            CreatedAt = DateTime.Now
        };
        var emp = new Employee
        {
            EmployeeCode = "SB001",
            FullName = "Nguyễn Văn Mẫu",
            PositionTitle = "Chuyên viên vận hành"
        };
        var comp = new Company
        {
            Code = companyCode,
            Name = companyName,
            Address = companyAddress,
            Hotline = companyHotline
        };
        var sampleAttachments = new List<FormSubmissionAttachment>
        {
            new FormSubmissionAttachment { FileName = "HoaDon_Mau.pdf", FileType = "PDF" }
        };

        return RenderPrintDocumentHtml(tpl, sub, emp, comp, "Phòng Vận Hành", sampleAttachments, logoUrl);
    }

    private static string FormatFieldValueHtml(FormFieldSchema field, JsonElement prop)
    {
        var type = (field.Type ?? "TEXT").Trim().ToUpperInvariant();
        if (type == "LINE_ITEMS")
        {
            return RenderLineItemsTable(field, prop);
        }

        if (prop.ValueKind is JsonValueKind.Null or JsonValueKind.Undefined) return "—";

        if (type == "CURRENCY")
        {
            var dec = ReadElementDecimal(prop);
            return dec.HasValue ? $"{FormatMoney(dec.Value)} VNĐ" : "—";
        }

        if (type == "DATE")
        {
            var raw = prop.ValueKind == JsonValueKind.String ? prop.GetString() : prop.ToString();
            if (!string.IsNullOrWhiteSpace(raw) && DateTime.TryParse(raw, out var dt))
            {
                return dt.ToString("dd/MM/yyyy");
            }
            return HtmlEscape(raw ?? "—");
        }

        string text = prop.ValueKind == JsonValueKind.String ? (prop.GetString() ?? "") : prop.ToString();
        if (string.IsNullOrWhiteSpace(text)) return "—";
        var encoded = HtmlEscape(text);
        return type == "TEXTAREA" ? encoded.Replace("\r\n", "<br/>").Replace("\n", "<br/>") : encoded;
    }

    private static string RenderLineItemsTable(FormFieldSchema field, JsonElement? arrayProp)
    {
        bool showAmount = field.ShowAmount != false;
        var cols = field.Columns != null && field.Columns.Count > 0
            ? field.Columns
            : (showAmount
                ? new List<string> { "Nội dung", "Số lượng", "Đơn giá (VNĐ)", "Ghi chú" }
                : new List<string> { "Tên vật tư / Hạng mục", "ĐVT", "Số lượng", "Ghi chú" });

        var sb = new StringBuilder();
        sb.Append("<table class=\"line-items-table\"><thead><tr><th style=\"width:36px;text-align:center;\">STT</th>");
        if (showAmount)
        {
            sb.Append($"<th>{HtmlEscape(cols.ElementAtOrDefault(0) ?? "Nội dung")}</th>");
            sb.Append($"<th style=\"width:68px;text-align:center;\">{HtmlEscape(cols.ElementAtOrDefault(1) ?? "SL")}</th>");
            sb.Append($"<th style=\"width:110px;text-align:right;\">{HtmlEscape(cols.ElementAtOrDefault(2) ?? "Đơn giá")}</th>");
            sb.Append("<th style=\"width:120px;text-align:right;\">Thành tiền</th>");
            sb.Append($"<th style=\"width:120px;\">{HtmlEscape(cols.ElementAtOrDefault(3) ?? "Ghi chú")}</th>");
        }
        else
        {
            sb.Append($"<th>{HtmlEscape(cols.ElementAtOrDefault(0) ?? "Tên vật tư")}</th>");
            sb.Append($"<th style=\"width:72px;text-align:center;\">{HtmlEscape(cols.ElementAtOrDefault(1) ?? "ĐVT")}</th>");
            sb.Append($"<th style=\"width:72px;text-align:center;\">{HtmlEscape(cols.ElementAtOrDefault(2) ?? "SL")}</th>");
            sb.Append($"<th>{HtmlEscape(cols.ElementAtOrDefault(3) ?? "Ghi chú")}</th>");
        }
        sb.Append("</tr></thead><tbody>");

        int index = 0;
        decimal grandTotal = 0m;
        if (arrayProp.HasValue && arrayProp.Value.ValueKind == JsonValueKind.Array)
        {
            foreach (var row in arrayProp.Value.EnumerateArray())
            {
                if (row.ValueKind != JsonValueKind.Object) continue;
                index++;
                string name = ReadStringProp(row, "name", "item", "description", "noiDung") ?? "";
                string unit = ReadStringProp(row, "unit", "dvt") ?? "";
                string note = ReadStringProp(row, "note", "ghiChu") ?? "";
                decimal qty = TryReadDecimal(row, "qty") ?? TryReadDecimal(row, "quantity") ?? TryReadDecimal(row, "soLuong") ?? 0m;
                decimal price = TryReadDecimal(row, "unitPrice") ?? TryReadDecimal(row, "price") ?? TryReadDecimal(row, "donGia") ?? 0m;
                decimal amt = TryReadDecimal(row, "amount") ?? TryReadDecimal(row, "thanhTien") ?? (qty * price);
                grandTotal += amt;

                sb.Append($"<tr><td style=\"text-align:center;\">{index}</td>");
                sb.Append($"<td>{HtmlEscape(name)}</td>");
                if (showAmount)
                {
                    sb.Append($"<td style=\"text-align:center;\">{qty:0.##}</td>");
                    sb.Append($"<td style=\"text-align:right;\">{FormatMoney(price)}</td>");
                    sb.Append($"<td style=\"text-align:right;font-weight:700;\">{FormatMoney(amt)}</td>");
                    sb.Append($"<td>{HtmlEscape(note)}</td>");
                }
                else
                {
                    sb.Append($"<td style=\"text-align:center;\">{HtmlEscape(unit)}</td>");
                    sb.Append($"<td style=\"text-align:center;font-weight:700;\">{qty:0.##}</td>");
                    sb.Append($"<td>{HtmlEscape(note)}</td>");
                }
                sb.Append("</tr>");
            }
        }

        if (index == 0)
        {
            int colSpan = showAmount ? 6 : 5;
            sb.Append($"<tr><td colspan=\"{colSpan}\" style=\"text-align:center;color:#64748b;font-style:italic;\">Chưa có dòng kê khai</td></tr>");
        }
        else if (showAmount)
        {
            sb.Append($"<tr class=\"total-row\"><td colspan=\"4\" style=\"text-align:right;font-weight:700;\">TỔNG CỘNG</td><td style=\"text-align:right;font-weight:800;\">{FormatMoney(grandTotal)}</td><td></td></tr>");
        }

        sb.Append("</tbody></table>");
        return sb.ToString();
    }

    private static string WrapPrintShellHtml(string paperSize, string orientation, string pageTitle, string bodyHtml)
    {
        bool isA5 = string.Equals(paperSize, "A5", StringComparison.OrdinalIgnoreCase);
        bool isLandscape = string.Equals(orientation, "LANDSCAPE", StringComparison.OrdinalIgnoreCase);
        string cssSize = isA5 ? (isLandscape ? "A5 landscape" : "A5 portrait") : (isLandscape ? "A4 landscape" : "A4 portrait");
        string sheetWidth = isA5 ? (isLandscape ? "210mm" : "148mm") : (isLandscape ? "297mm" : "210mm");
        string sheetMinHeight = isA5 ? (isLandscape ? "148mm" : "210mm") : (isLandscape ? "210mm" : "297mm");
        string pageMargin = isA5 ? "8mm" : "12mm";

        return $$"""
        <!DOCTYPE html>
        <html lang="vi">
        <head>
          <meta charset="utf-8" />
          <title>{{HtmlEscape(pageTitle)}}</title>
          <style>
            @page { size: {{cssSize}}; margin: {{pageMargin}}; }
            * { box-sizing: border-box; }
            html, body {
              margin: 0;
              padding: 0;
              font-family: 'Times New Roman', 'Segoe UI', Arial, serif;
              color: #0f172a;
              background: #f1f5f9;
              font-size: {{(isA5 ? "12px" : "13.5px")}};
              line-height: 1.45;
            }
            .print-sheet {
              width: {{sheetWidth}};
              min-height: {{sheetMinHeight}};
              margin: 14px auto;
              background: #ffffff;
              padding: {{(isA5 ? "10mm" : "14mm")}};
              box-shadow: 0 4px 20px rgba(15,23,42,0.12);
            }
            .form-header-table { width: 100%; border-collapse: collapse; border-bottom: 1.5px solid #0f172a; padding-bottom: 8px; margin-bottom: 10px; }
            .form-header-table td { border: none; padding: 0 0 8px 0; }
            .company-brand-row { display: flex; align-items: center; gap: 10px; }
            .company-logo { max-height: 46px; max-width: 110px; object-fit: contain; }
            .company-name { font-size: {{(isA5 ? "13px" : "15px")}}; font-weight: 700; text-transform: uppercase; color: #0f172a; }
            .company-sub { font-size: 11.5px; color: #475569; margin-top: 2px; }
            .form-meta-box { font-size: 11.5px; line-height: 1.4; }
            .code-highlight { font-family: Consolas, monospace; font-weight: 700; color: #0056B3; }
            .qr-wrap { margin-top: 4px; display: inline-block; }
            .doc-title { text-align: center; font-size: {{(isA5 ? "16px" : "20px")}}; font-weight: 700; text-transform: uppercase; margin: 12px 0 4px; letter-spacing: 0.4px; }
            .doc-subtitle { text-align: center; font-style: italic; font-size: 12.5px; color: #334155; margin-bottom: 12px; }
            .info-grid { width: 100%; border-collapse: collapse; margin-bottom: 10px; }
            .info-grid td { padding: 4px 6px; border: none; vertical-align: top; }
            .section-block { margin: 8px 0; }
            .section-label { font-weight: 700; margin-bottom: 4px; }
            .line-items-table { width: 100%; border-collapse: collapse; margin-top: 4px; font-size: {{(isA5 ? "11.5px" : "12.5px")}}; }
            .line-items-table th, .line-items-table td { border: 1px solid #334155; padding: 5px 7px; vertical-align: top; }
            .line-items-table th { background: #f1f5f9; font-weight: 700; }
            .line-items-table tr.total-row td { background: #f8fafc; }
            .amount-summary-box { margin: 10px 0; padding: 8px 10px; background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 4px; line-height: 1.55; }
            .amount-number { font-size: {{(isA5 ? "13.5px" : "15px")}}; font-weight: 700; color: #b91c1c; }
            .signature-table { width: 100%; border-collapse: collapse; margin-top: 18px; page-break-inside: avoid; }
            .signature-table td { border: none; text-align: center; vertical-align: top; padding: 4px 6px; }
            .signature-table.cols-2 td { width: 50%; }
            .signature-table.cols-3 td { width: 33.33%; }
            .signature-table.cols-4 td { width: 25%; }
            .sig-note { font-size: 11px; font-style: italic; color: #475569; }
            .sig-space { height: {{(isA5 ? "42px" : "62px")}}; }
            .sig-name { font-weight: 700; }
            @media print {
              html, body { background: #ffffff; }
              .print-sheet { width: auto; min-height: auto; margin: 0; padding: 0; box-shadow: none; }
            }
          </style>
        </head>
        <body>
          <div class="print-sheet">
            {{bodyHtml}}
          </div>
        </body>
        </html>
        """;
    }

    /// <summary>
    /// Sinh mã QR SVG chuẩn ISO/IEC 18004 (Version 2 - 25x25, ECC Level L, Byte Mode, tối đa 32 bytes UTF-8).
    /// Hoàn toàn không phụ thuộc thư viện ngoài; máy quét & camera điện thoại đọc trực tiếp được mã phiếu.
    /// </summary>
    public static string GenerateQrSvg(string text, int pixelSize = 68)
    {
        var bytes = Encoding.UTF8.GetBytes(text ?? "");
        if (bytes.Length > 32) bytes = bytes[..32];

        // QR Version 2-L: 25x25 modules, 34 data codewords, 10 EC codewords
        const int size = 25;
        const int dataCodewords = 34;
        const int ecCodewords = 10;

        var bits = new List<int>();
        void AppendBits(int val, int len)
        {
            for (int i = len - 1; i >= 0; i--) bits.Add((val >> i) & 1);
        }

        // Byte mode indicator (0100) + 8-bit length + payload bytes + terminator
        AppendBits(0b0100, 4);
        AppendBits(bytes.Length, 8);
        foreach (var b in bytes) AppendBits(b, 8);
        int maxDataBits = dataCodewords * 8;
        int termLen = Math.Min(4, maxDataBits - bits.Count);
        AppendBits(0, termLen);
        while (bits.Count % 8 != 0) bits.Add(0);

        var data = new byte[dataCodewords];
        for (int i = 0; i < bits.Count / 8 && i < dataCodewords; i++)
        {
            int v = 0;
            for (int b = 0; b < 8; b++) v = (v << 1) | bits[i * 8 + b];
            data[i] = (byte)v;
        }
        int padIdx = bits.Count / 8;
        byte[] padBytes = { 0xEC, 0x11 };
        for (int p = 0; padIdx < dataCodewords; padIdx++, p++)
            data[padIdx] = padBytes[p & 1];

        var ecc = ComputeReedSolomon(data, ecCodewords);
        var allCodewords = new byte[dataCodewords + ecCodewords];
        Buffer.BlockCopy(data, 0, allCodewords, 0, dataCodewords);
        Buffer.BlockCopy(ecc, 0, allCodewords, dataCodewords, ecCodewords);

        var modules = new bool[size, size];
        var isFunction = new bool[size, size];

        void SetFunc(int r, int c, bool dark)
        {
            if (r < 0 || c < 0 || r >= size || c >= size) return;
            modules[r, c] = dark;
            isFunction[r, c] = true;
        }

        void DrawFinder(int top, int left)
        {
            for (int dr = -1; dr <= 7; dr++)
            {
                for (int dc = -1; dc <= 7; dc++)
                {
                    int r = top + dr, c = left + dc;
                    if (r < 0 || c < 0 || r >= size || c >= size) continue;
                    bool dark = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6 &&
                                (dr == 0 || dr == 6 || dc == 0 || dc == 6 || (dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4));
                    SetFunc(r, c, dark);
                }
            }
        }

        DrawFinder(0, 0);
        DrawFinder(0, size - 7);
        DrawFinder(size - 7, 0);

        // Alignment pattern for Version 2 at (18, 18)
        for (int dr = -2; dr <= 2; dr++)
            for (int dc = -2; dc <= 2; dc++)
                SetFunc(18 + dr, 18 + dc, Math.Max(Math.Abs(dr), Math.Abs(dc)) != 1);

        // Timing patterns
        for (int i = 8; i < size - 8; i++)
        {
            SetFunc(6, i, (i & 1) == 0);
            SetFunc(i, 6, (i & 1) == 0);
        }

        // Dark module
        SetFunc(size - 8, 8, true);

        // Reserve format info areas (will write after data placement)
        for (int i = 0; i < 9; i++)
        {
            if (i != 6) { isFunction[8, i] = true; isFunction[i, 8] = true; }
        }
        for (int i = 0; i < 8; i++)
        {
            isFunction[8, size - 1 - i] = true;
            isFunction[size - 1 - i, 8] = true;
        }

        // Place data bits in zig-zag with Mask 0: (r + c) % 2 == 0
        int bitPos = 0;
        int totalBits = allCodewords.Length * 8;
        bool upward = true;
        for (int right = size - 1; right >= 1; right -= 2)
        {
            if (right == 6) right = 5;
            for (int vert = 0; vert < size; vert++)
            {
                int r = upward ? (size - 1 - vert) : vert;
                for (int j = 0; j < 2; j++)
                {
                    int c = right - j;
                    if (isFunction[r, c]) continue;
                    bool bit = false;
                    if (bitPos < totalBits)
                    {
                        bit = ((allCodewords[bitPos >> 3] >> (7 - (bitPos & 7))) & 1) != 0;
                        bitPos++;
                    }
                    if (((r + c) & 1) == 0) bit = !bit;
                    modules[r, c] = bit;
                }
            }
            upward = !upward;
        }

        // Format info for ECC Level L (01) + Mask 0 (000) -> 15-bit BCH + mask = 0x77C4
        const int formatBits = 0x77C4;
        for (int i = 0; i <= 5; i++) modules[8, i] = ((formatBits >> (14 - i)) & 1) != 0;
        modules[8, 7] = ((formatBits >> 8) & 1) != 0;
        modules[8, 8] = ((formatBits >> 7) & 1) != 0;
        modules[7, 8] = ((formatBits >> 6) & 1) != 0;
        for (int i = 9; i < 15; i++) modules[14 - i, 8] = ((formatBits >> (14 - i)) & 1) != 0;

        for (int i = 0; i < 8; i++) modules[8, size - 1 - i] = ((formatBits >> i) & 1) != 0;
        for (int i = 8; i < 15; i++) modules[size - 15 + i, 8] = ((formatBits >> i) & 1) != 0;

        const int quiet = 2;
        int viewBox = size + quiet * 2;
        var sb = new StringBuilder();
        sb.Append($"<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"{pixelSize}\" height=\"{pixelSize}\" viewBox=\"0 0 {viewBox} {viewBox}\" shape-rendering=\"crispEdges\">");
        sb.Append($"<rect width=\"{viewBox}\" height=\"{viewBox}\" fill=\"#ffffff\"/>");
        sb.Append("<path fill=\"#0f172a\" d=\"");
        for (int r = 0; r < size; r++)
        {
            for (int c = 0; c < size; c++)
            {
                if (modules[r, c]) sb.Append($"M{c + quiet},{r + quiet}h1v1h-1z");
            }
        }
        sb.Append("\"/></svg>");
        return sb.ToString();
    }

    private static byte[] ComputeReedSolomon(byte[] data, int ecLen)
    {
        var gen = new byte[ecLen];
        gen[ecLen - 1] = 1;
        byte root = 1;
        for (int i = 0; i < ecLen; i++)
        {
            for (int j = 0; j < ecLen; j++)
            {
                gen[j] = GfMul(gen[j], root);
                if (j + 1 < ecLen) gen[j] ^= gen[j + 1];
            }
            root = GfMul(root, 0x02);
        }

        var rem = new byte[ecLen];
        foreach (var b in data)
        {
            byte factor = (byte)(b ^ rem[0]);
            Array.Copy(rem, 1, rem, 0, ecLen - 1);
            rem[ecLen - 1] = 0;
            for (int j = 0; j < ecLen; j++) rem[j] ^= GfMul(gen[j], factor);
        }
        return rem;
    }

    private static byte GfMul(byte x, byte y)
    {
        int z = 0;
        for (int i = 7; i >= 0; i--)
        {
            z = (z << 1) ^ ((z >> 7) * 0x11D);
            z ^= ((y >> i) & 1) * x;
        }
        return (byte)z;
    }

    private static bool TryGetPropertyIgnoreCase(JsonElement obj, string name, out JsonElement value)
    {
        if (obj.TryGetProperty(name, out value)) return true;
        foreach (var p in obj.EnumerateObject())
        {
            if (string.Equals(p.Name, name, StringComparison.OrdinalIgnoreCase))
            {
                value = p.Value;
                return true;
            }
        }
        value = default;
        return false;
    }

    private static decimal? TryReadDecimal(JsonElement obj, string propName)
    {
        if (!TryGetPropertyIgnoreCase(obj, propName, out var prop)) return null;
        return ReadElementDecimal(prop);
    }

    private static decimal? ReadElementDecimal(JsonElement prop)
    {
        if (prop.ValueKind == JsonValueKind.Number && prop.TryGetDecimal(out var d)) return d;
        if (prop.ValueKind == JsonValueKind.String)
        {
            var s = prop.GetString()?.Replace(",", "").Replace(" ", "").Trim();
            if (decimal.TryParse(s, NumberStyles.Any, CultureInfo.InvariantCulture, out var parsed)) return parsed;
        }
        return null;
    }

    private static string? ReadStringProp(JsonElement obj, params string[] names)
    {
        foreach (var name in names)
        {
            if (TryGetPropertyIgnoreCase(obj, name, out var prop) && prop.ValueKind != JsonValueKind.Null)
            {
                return prop.ValueKind == JsonValueKind.String ? prop.GetString() : prop.ToString();
            }
        }
        return null;
    }
}
