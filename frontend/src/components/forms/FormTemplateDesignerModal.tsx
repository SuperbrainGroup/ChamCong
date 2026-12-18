import React, { useEffect, useRef, useState } from 'react';
import { api } from '../../api/client';
import { useToast } from '../../context/ToastContext';
import {
  Department,
  FormCategory,
  FormFieldSchema,
  FormFieldType,
  FormOrientation,
  FormPaperSize,
  FormTemplate,
} from '../../types';
import {
  buildCompanyHeaderSnippet,
  buildSignatureBlockSnippet,
  buildStarterPrintTemplateHtml,
  parseFieldsSchema,
  slugifyFieldKey,
  SYSTEM_TEMPLATE_TOKENS,
} from '../../utils/formUtils';
import { PrintPreviewModal } from './PrintPreviewModal';
import {
  X,
  Plus,
  Trash2,
  ArrowUp,
  ArrowDown,
  Eye,
  Save,
  Code,
  FileText,
  Bold,
  Italic,
  Underline,
  AlignLeft,
  AlignCenter,
  AlignRight,
  Building2,
  PenTool,
  Braces,
  Sparkles,
  CheckCircle2,
} from 'lucide-react';

interface FormTemplateDesignerModalProps {
  isOpen: boolean;
  companyId: number;
  departments: Department[];
  editingTemplate: FormTemplate | null;
  onClose: () => void;
  onSaved: () => void;
}

const FIELD_TYPE_OPTIONS: Array<{ value: FormFieldType; label: string }> = [
  { value: 'TEXT', label: 'Văn bản ngắn (TEXT)' },
  { value: 'TEXTAREA', label: 'Văn bản nhiều dòng (TEXTAREA)' },
  { value: 'NUMBER', label: 'Số lượng (NUMBER)' },
  { value: 'CURRENCY', label: 'Số tiền VNĐ (CURRENCY)' },
  { value: 'DATE', label: 'Ngày tháng (DATE)' },
  { value: 'SELECT', label: 'Danh sách chọn (SELECT)' },
  { value: 'LINE_ITEMS', label: 'Bảng kê nhiều dòng (LINE_ITEMS)' },
];

export const FormTemplateDesignerModal: React.FC<FormTemplateDesignerModalProps> = ({
  isOpen,
  companyId,
  departments,
  editingTemplate,
  onClose,
  onSaved,
}) => {
  const toast = useToast();
  const [step, setStep] = useState<1 | 2>(1);

  // Step 1: Metadata & Fields Schema
  const [formCode, setFormCode] = useState('');
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<FormCategory>('FINANCE');
  const [description, setDescription] = useState('');
  const [paperSize, setPaperSize] = useState<FormPaperSize>('A4');
  const [orientation, setOrientation] = useState<FormOrientation>('PORTRAIT');
  const [requireAttachment, setRequireAttachment] = useState(false);
  const [attachmentGuide, setAttachmentGuide] = useState('');
  const [hasAmountField, setHasAmountField] = useState(true);
  const [allowedDeptIds, setAllowedDeptIds] = useState<number[]>([]);
  const [isActive, setIsActive] = useState(true);
  const [fields, setFields] = useState<FormFieldSchema[]>([]);

  // Step 2: Visual Print Designer
  const [printHtml, setPrintHtml] = useState('');
  const [editorMode, setEditorMode] = useState<'visual' | 'html'>('visual');
  const [showFieldMenu, setShowFieldMenu] = useState(false);
  const [showSigMenu, setShowSigMenu] = useState(false);
  const visualEditorRef = useRef<HTMLDivElement | null>(null);
  const htmlTextareaRef = useRef<HTMLTextAreaElement | null>(null);

  const [saving, setSaving] = useState(false);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewHtml, setPreviewHtml] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setStep(1);
    setEditorMode('visual');
    setShowFieldMenu(false);
    setShowSigMenu(false);
    setPreviewHtml(null);

    if (editingTemplate) {
      setFormCode(editingTemplate.formCode);
      setTitle(editingTemplate.title);
      setCategory(editingTemplate.category || 'FINANCE');
      setDescription(editingTemplate.description || '');
      setPaperSize(editingTemplate.paperSize || 'A4');
      setOrientation(editingTemplate.orientation || 'PORTRAIT');
      setRequireAttachment(Boolean(editingTemplate.requireAttachment));
      setAttachmentGuide(editingTemplate.attachmentGuide || '');
      setHasAmountField(Boolean(editingTemplate.hasAmountField));
      setAllowedDeptIds(editingTemplate.allowedDepartmentIds || []);
      setIsActive(editingTemplate.isActive);
      setFields(parseFieldsSchema(editingTemplate.fieldsSchemaJson));
      setPrintHtml(editingTemplate.printTemplateHtml || '');
    } else {
      const defaultFields: FormFieldSchema[] = [
        {
          key: 'noi_dung_de_xuat',
          label: 'Nội dung đề xuất',
          type: 'TEXTAREA',
          required: true,
          placeholder: 'Nhập chi tiết nội dung đề xuất...',
        },
        {
          key: 'so_tien_de_nghi',
          label: 'Số tiền đề nghị (VNĐ)',
          type: 'CURRENCY',
          required: true,
          isAmountSource: true,
        },
      ];
      setFormCode('');
      setTitle('');
      setCategory('FINANCE');
      setDescription('');
      setPaperSize('A4');
      setOrientation('PORTRAIT');
      setRequireAttachment(false);
      setAttachmentGuide('');
      setHasAmountField(true);
      setAllowedDeptIds([]);
      setIsActive(true);
      setFields(defaultFields);
      setPrintHtml(buildStarterPrintTemplateHtml('PHIẾU ĐỀ XUẤT MỚI', defaultFields, true));
    }
  }, [isOpen, editingTemplate]);

  useEffect(() => {
    if (step === 2 && editorMode === 'visual' && visualEditorRef.current) {
      if (visualEditorRef.current.innerHTML !== printHtml) {
        visualEditorRef.current.innerHTML = printHtml;
      }
    }
  }, [step, editorMode]);

  const syncFromVisual = (): string => {
    if (editorMode === 'visual' && visualEditorRef.current) {
      const html = visualEditorRef.current.innerHTML;
      setPrintHtml(html);
      return html;
    }
    return printHtml;
  };

  const insertHtmlAtCursor = (snippet: string) => {
    if (editorMode === 'visual' && visualEditorRef.current) {
      visualEditorRef.current.focus();
      try {
        document.execCommand('insertHTML', false, snippet);
      } catch {
        visualEditorRef.current.innerHTML += snippet;
      }
      setPrintHtml(visualEditorRef.current.innerHTML);
    } else if (htmlTextareaRef.current) {
      const el = htmlTextareaRef.current;
      const start = el.selectionStart ?? printHtml.length;
      const end = el.selectionEnd ?? printHtml.length;
      const updated = printHtml.slice(0, start) + snippet + printHtml.slice(end);
      setPrintHtml(updated);
      setTimeout(() => {
        el.focus();
        el.setSelectionRange(start + snippet.length, start + snippet.length);
      }, 0);
    } else {
      setPrintHtml((prev) => `${prev}\n${snippet}`);
    }
  };

  const applyFormatCmd = (cmd: string) => {
    if (editorMode !== 'visual' || !visualEditorRef.current) return;
    visualEditorRef.current.focus();
    document.execCommand(cmd, false);
    setPrintHtml(visualEditorRef.current.innerHTML);
  };

  const addField = () => {
    const idx = fields.length + 1;
    setFields((prev) => [
      ...prev,
      {
        key: `truong_${idx}`,
        label: `Trường thông tin ${idx}`,
        type: 'TEXT',
        required: false,
        placeholder: '',
      },
    ]);
  };

  const updateField = (index: number, patch: Partial<FormFieldSchema>) => {
    setFields((prev) =>
      prev.map((f, i) => {
        if (i !== index) return f;
        const next = { ...f, ...patch };
        if (patch.type === 'SELECT' && (!next.options || next.options.length === 0)) {
          next.options = ['Lựa chọn 1', 'Lựa chọn 2'];
        }
        if (patch.type === 'LINE_ITEMS' && (!next.columns || next.columns.length === 0)) {
          next.columns = ['Nội dung hạng mục', 'Số lượng', 'Đơn giá (VNĐ)', 'Ghi chú'];
          next.showAmount = true;
          next.isAmountSource = true;
        }
        return next;
      })
    );
  };

  const removeField = (index: number) => {
    setFields((prev) => prev.filter((_, i) => i !== index));
  };

  const moveField = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= fields.length) return;
    setFields((prev) => {
      const arr = [...prev];
      const [item] = arr.splice(index, 1);
      arr.splice(target, 0, item);
      return arr;
    });
  };

  const handleRegenerateStarterHtml = () => {
    const html = buildStarterPrintTemplateHtml(title || 'PHIẾU ĐỀ XUẤT', fields, hasAmountField);
    setPrintHtml(html);
    if (visualEditorRef.current && editorMode === 'visual') {
      visualEditorRef.current.innerHTML = html;
    }
    toast.success('Đã tạo lại bố cục trang in chuẩn từ danh sách trường ở Bước 1.');
  };

  const handlePreviewPrint = async () => {
    const currentHtml = syncFromVisual();
    setPreviewLoading(true);
    try {
      const res = await api.post<{ html: string }>('/form-templates/preview-print', {
        companyId,
        formCode: formCode || 'FORM',
        title: title || 'Xem trước biểu mẫu',
        paperSize,
        orientation,
        hasAmountField,
        fieldsSchemaJson: JSON.stringify(fields),
        printTemplateHtml: currentHtml,
      });
      setPreviewHtml(res.data.html);
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Không thể tạo bản xem trước.');
    } finally {
      setPreviewLoading(false);
    }
  };

  const handleSave = async () => {
    const cleanCode = formCode.trim().toUpperCase();
    const cleanTitle = title.trim();
    if (!cleanCode || !cleanTitle) {
      toast.error('Vui lòng nhập Mã biểu mẫu và Tên biểu mẫu ở Bước 1.');
      setStep(1);
      return;
    }

    const keys = fields.map((f) => f.key.trim()).filter(Boolean);
    if (new Set(keys).size !== keys.length) {
      toast.error('Có mã trường (key) bị trùng lặp ở Bước 1. Vui lòng đặt key duy nhất cho mỗi trường.');
      setStep(1);
      return;
    }

    const currentHtml = syncFromVisual();
    setSaving(true);
    const payload = {
      companyId,
      formCode: cleanCode,
      title: cleanTitle,
      category,
      description: description.trim() || null,
      paperSize,
      orientation,
      requireAttachment,
      attachmentGuide: attachmentGuide.trim() || null,
      hasAmountField,
      fieldsSchemaJson: JSON.stringify(fields),
      printTemplateHtml: currentHtml,
      allowedDepartmentIds: allowedDeptIds,
      isActive,
    };

    try {
      if (editingTemplate) {
        await api.put(`/form-templates/${editingTemplate.id}`, payload);
        toast.success('Đã cập nhật biểu mẫu và thiết kế bản in thành công.');
      } else {
        await api.post('/form-templates', payload);
        toast.success('Đã khởi tạo biểu mẫu mới thành công.');
      }
      onSaved();
      onClose();
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Lỗi khi lưu biểu mẫu.');
    } finally {
      setSaving(false);
    }
  };

  if (!isOpen) return null;

  // Paper dimensions in px for real-proportion visual canvas preview
  const canvasDimensions =
    paperSize === 'A5'
      ? orientation === 'LANDSCAPE'
        ? { width: '794px', minHeight: '560px', label: 'A5 Ngang (210 × 148 mm)' }
        : { width: '560px', minHeight: '794px', label: 'A5 Dọc (148 × 210 mm)' }
      : orientation === 'LANDSCAPE'
        ? { width: '1040px', minHeight: '735px', label: 'A4 Ngang (297 × 210 mm)' }
        : { width: '794px', minHeight: '1040px', label: 'A4 Dọc (210 × 297 mm)' };

  return (
    <>
      <div className="fixed inset-0 z-[80] bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4">
        <div className="bg-white rounded-2xl w-full max-w-6xl h-[93vh] flex flex-col shadow-2xl overflow-hidden border border-slate-200">
          {/* Header */}
          <div className="px-5 py-3.5 border-b border-slate-200 bg-gradient-to-r from-blue-50/70 to-white flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-[#0056B3] text-white flex items-center justify-center shadow-xs">
                <FileText className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-base font-black text-slate-900">
                  {editingTemplate ? `Chỉnh sửa Biểu Mẫu [${editingTemplate.formCode}]` : 'Thiết Kế Biểu Mẫu & Bản In Mới'}
                </h2>
                <p className="text-xs text-slate-500">
                  Cấu hình trường nhập liệu động riêng & Thiết kế bản in trực quan chuẩn khổ A4/A5
                </p>
              </div>
            </div>

            {/* 2-step Switcher */}
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  syncFromVisual();
                  setStep(1);
                }}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-bold border transition inline-flex items-center gap-1.5 ${
                  step === 1
                    ? 'bg-[#0056B3] text-white border-[#0056B3]'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                }`}
              >
                <span className="w-5 h-5 rounded-full bg-white/20 flex items-center justify-center text-[11px]">1</span>
                <span>Cấu hình Ô nhập liệu ({fields.length})</span>
              </button>
              <button
                type="button"
                onClick={() => setStep(2)}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-bold border transition inline-flex items-center gap-1.5 ${
                  step === 2
                    ? 'bg-[#0056B3] text-white border-[#0056B3]'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                }`}
              >
                <span className="w-5 h-5 rounded-full bg-white/20 flex items-center justify-center text-[11px]">2</span>
                <span>Thiết kế Trang in ({paperSize})</span>
              </button>
              <button
                type="button"
                onClick={onClose}
                className="w-9 h-9 flex items-center justify-center rounded-xl border border-slate-200 hover:bg-slate-100 text-slate-500 ml-1"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Body */}
          <div className="flex-1 overflow-y-auto bg-slate-50/70">
            {/* STEP 1: METADATA & FIELDS SCHEMA */}
            {step === 1 && (
              <div className="p-5 space-y-5 max-w-5xl mx-auto">
                <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-4">
                  <h3 className="text-xs font-black uppercase tracking-wider text-slate-500">
                    Thông tin chung & Quy tắc chứng từ
                  </h3>
                  <div className="grid grid-cols-1 md:grid-cols-4 gap-3 text-xs">
                    <div>
                      <label className="font-bold text-slate-700 block mb-1">Mã biểu mẫu (Prefix) *</label>
                      <input
                        type="text"
                        placeholder="VD: DNTT, DNTU, HHP"
                        value={formCode}
                        onChange={(e) => setFormCode(e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, ''))}
                        className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-slate-50 focus:bg-white font-mono font-bold uppercase"
                      />
                    </div>
                    <div className="md:col-span-2">
                      <label className="font-bold text-slate-700 block mb-1">Tên biểu mẫu *</label>
                      <input
                        type="text"
                        placeholder="VD: Phiếu Đề Nghị Hoàn Học Phí"
                        value={title}
                        onChange={(e) => setTitle(e.target.value)}
                        className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-slate-50 focus:bg-white font-bold"
                      />
                    </div>
                    <div>
                      <label className="font-bold text-slate-700 block mb-1">Phân nhóm</label>
                      <select
                        value={category}
                        onChange={(e) => setCategory(e.target.value as FormCategory)}
                        className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-slate-50 focus:bg-white font-bold"
                      >
                        <option value="FINANCE">Tài chính / Kế toán</option>
                        <option value="WAREHOUSE">Kho / Tài sản</option>
                        <option value="HR">Nhân sự / Hành chính</option>
                        <option value="ACADEMIC">Đào tạo / Tuyển sinh</option>
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                    <div>
                      <label className="font-bold text-slate-700 block mb-1">Hướng dẫn ngắn cho nhân viên</label>
                      <input
                        type="text"
                        placeholder="Khi nào dùng biểu mẫu này..."
                        value={description}
                        onChange={(e) => setDescription(e.target.value)}
                        className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-slate-50 focus:bg-white"
                      />
                    </div>
                    <div>
                      <label className="font-bold text-slate-700 block mb-1">Hướng dẫn đính kèm chứng từ</label>
                      <input
                        type="text"
                        placeholder="VD: Đính kèm ảnh chụp/PDF hóa đơn GTGT hoặc báo giá..."
                        value={attachmentGuide}
                        onChange={(e) => setAttachmentGuide(e.target.value)}
                        className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-slate-50 focus:bg-white"
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-5 pt-1 text-xs">
                    <label className="inline-flex items-center gap-2 font-bold text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={requireAttachment}
                        onChange={(e) => setRequireAttachment(e.target.checked)}
                        className="w-4 h-4 accent-[#0056B3]"
                      />
                      <span>Bắt buộc đính kèm file chứng từ mới cho lưu & in</span>
                    </label>
                    <label className="inline-flex items-center gap-2 font-bold text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={hasAmountField}
                        onChange={(e) => setHasAmountField(e.target.checked)}
                        className="w-4 h-4 accent-[#0056B3]"
                      />
                      <span>Biểu mẫu có tổng số tiền (thống kê tiền theo tháng)</span>
                    </label>
                    <label className="inline-flex items-center gap-2 font-bold text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={isActive}
                        onChange={(e) => setIsActive(e.target.checked)}
                        className="w-4 h-4 accent-emerald-600"
                      />
                      <span>Đang kích hoạt cho nhân viên sử dụng</span>
                    </label>
                  </div>

                  {/* Department Scope */}
                  {departments.length > 0 && (
                    <div className="pt-2 border-t border-slate-100 text-xs">
                      <div className="font-bold text-slate-700 mb-1.5">
                        Phạm vi phòng ban được dùng <span className="font-normal text-slate-400">(Để trống = Tất cả phòng ban)</span>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {departments.map((d) => {
                          const checked = allowedDeptIds.includes(d.id);
                          return (
                            <label
                              key={d.id}
                              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border cursor-pointer transition ${
                                checked ? 'bg-blue-50 border-blue-300 text-[#0056B3] font-bold' : 'bg-slate-50 border-slate-200 text-slate-600'
                              }`}
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={(e) => {
                                  setAllowedDeptIds((prev) =>
                                    e.target.checked ? [...prev, d.id] : prev.filter((x) => x !== d.id)
                                  );
                                }}
                                className="w-3.5 h-3.5"
                              />
                              <span>{d.name}</span>
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>

                {/* Fields Builder */}
                <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <div>
                      <h3 className="text-xs font-black uppercase tracking-wider text-slate-700">
                        Cấu hình các trường nhập liệu riêng (FieldsSchemaJson)
                      </h3>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        Thông tin nhân viên (Họ tên, Mã NV, Phòng ban, Chức vụ, Cơ sở) đã tự động điền — chỉ cần thêm các trường đặc thù của mẫu này.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={addField}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#0056B3] hover:bg-[#004494] text-white text-xs font-bold shadow-2xs"
                    >
                      <Plus className="w-3.5 h-3.5" /> Thêm trường nhập
                    </button>
                  </div>

                  <div className="space-y-2.5">
                    {fields.map((field, idx) => (
                      <div
                        key={idx}
                        className="p-3 rounded-xl border border-slate-200 bg-slate-50/70 space-y-2.5 text-xs"
                      >
                        <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-end">
                          <div className="md:col-span-4">
                            <label className="text-[11px] font-bold text-slate-600 block mb-1">Nhãn hiển thị (Label)</label>
                            <input
                              type="text"
                              value={field.label}
                              onChange={(e) => {
                                const nextLabel = e.target.value;
                                updateField(idx, {
                                  label: nextLabel,
                                  key: field.key.startsWith('truong_') ? slugifyFieldKey(nextLabel) : field.key,
                                });
                              }}
                              className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white font-semibold"
                            />
                          </div>
                          <div className="md:col-span-3">
                            <label className="text-[11px] font-bold text-slate-600 block mb-1">
                              Mã biến <span className="font-mono text-[#0056B3]">{`{{${field.key}}}`}</span>
                            </label>
                            <input
                              type="text"
                              value={field.key}
                              onChange={(e) =>
                                updateField(idx, {
                                  key: e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ''),
                                })
                              }
                              className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white font-mono text-[#0056B3]"
                            />
                          </div>
                          <div className="md:col-span-3">
                            <label className="text-[11px] font-bold text-slate-600 block mb-1">Kiểu dữ liệu</label>
                            <select
                              value={field.type}
                              onChange={(e) => updateField(idx, { type: e.target.value as FormFieldType })}
                              className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white font-bold"
                            >
                              {FIELD_TYPE_OPTIONS.map((opt) => (
                                <option key={opt.value} value={opt.value}>
                                  {opt.label}
                                </option>
                              ))}
                            </select>
                          </div>
                          <div className="md:col-span-2 flex items-center justify-end gap-1">
                            <button
                              type="button"
                              onClick={() => moveField(idx, -1)}
                              disabled={idx === 0}
                              className="p-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 disabled:opacity-40"
                              title="Đưa lên"
                            >
                              <ArrowUp className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => moveField(idx, 1)}
                              disabled={idx === fields.length - 1}
                              className="p-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 disabled:opacity-40"
                              title="Đưa xuống"
                            >
                              <ArrowDown className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => removeField(idx)}
                              className="p-1.5 rounded-lg border border-red-200 bg-red-50 hover:bg-red-100 text-red-600"
                              title="Xóa trường"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-4">
                          <label className="inline-flex items-center gap-1.5 font-semibold text-slate-700 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={Boolean(field.required)}
                              onChange={(e) => updateField(idx, { required: e.target.checked })}
                            />
                            Bắt buộc nhập
                          </label>

                          {(field.type === 'CURRENCY' || field.type === 'LINE_ITEMS') && (
                            <label className="inline-flex items-center gap-1.5 font-semibold text-[#0056B3] cursor-pointer">
                              <input
                                type="checkbox"
                                checked={Boolean(field.isAmountSource)}
                                onChange={(e) => updateField(idx, { isAmountSource: e.target.checked })}
                              />
                              Dùng để cộng vào Tổng tiền
                            </label>
                          )}

                          {field.type === 'LINE_ITEMS' && (
                            <label className="inline-flex items-center gap-1.5 font-semibold text-slate-700 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={field.showAmount !== false}
                                onChange={(e) => updateField(idx, { showAmount: e.target.checked })}
                              />
                              Hiển thị cột Đơn giá & Thành tiền
                            </label>
                          )}

                          {field.type !== 'SELECT' && field.type !== 'LINE_ITEMS' && field.type !== 'DATE' && (
                            <input
                              type="text"
                              placeholder="Gợi ý nhập (placeholder)..."
                              value={field.placeholder || ''}
                              onChange={(e) => updateField(idx, { placeholder: e.target.value })}
                              className="flex-1 min-w-[200px] px-2.5 py-1 border border-slate-200 rounded-lg bg-white text-[11px]"
                            />
                          )}
                        </div>

                        {field.type === 'SELECT' && (
                          <div>
                            <label className="text-[11px] font-bold text-slate-600 block mb-1">
                              Danh sách lựa chọn (ngăn cách bằng dấu phẩy)
                            </label>
                            <input
                              type="text"
                              value={(field.options || []).join(', ')}
                              onChange={(e) =>
                                updateField(idx, {
                                  options: e.target.value
                                    .split(',')
                                    .map((s) => s.trim())
                                    .filter(Boolean),
                                })
                              }
                              className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white"
                            />
                          </div>
                        )}

                        {field.type === 'LINE_ITEMS' && (
                          <div>
                            <label className="text-[11px] font-bold text-slate-600 block mb-1">
                              Tên 4 cột bảng kê (ngăn cách bằng dấu phẩy — VD: Nội dung, Số lượng, Đơn giá, Ghi chú)
                            </label>
                            <input
                              type="text"
                              value={(field.columns || []).join(', ')}
                              onChange={(e) =>
                                updateField(idx, {
                                  columns: e.target.value
                                    .split(',')
                                    .map((s) => s.trim())
                                    .filter(Boolean),
                                })
                              }
                              className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white"
                            />
                          </div>
                        )}
                      </div>
                    ))}
                    {fields.length === 0 && (
                      <div className="p-6 text-center text-xs text-slate-400 border border-dashed rounded-xl">
                        Chưa có trường nhập liệu nào. Bấm "Thêm trường nhập" để bắt đầu.
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* STEP 2: VISUAL PRINT DESIGNER */}
            {step === 2 && (
              <div className="flex flex-col h-full">
                {/* Designer Toolbar */}
                <div className="px-4 py-2.5 bg-white border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 sticky top-0 z-20">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {/* Paper Size & Orientation */}
                    <select
                      value={paperSize}
                      onChange={(e) => setPaperSize(e.target.value as FormPaperSize)}
                      className="px-2.5 py-1.5 text-xs font-bold border border-slate-200 rounded-lg bg-slate-50"
                    >
                      <option value="A4">Khổ A4</option>
                      <option value="A5">Khổ A5</option>
                    </select>
                    <select
                      value={orientation}
                      onChange={(e) => setOrientation(e.target.value as FormOrientation)}
                      className="px-2.5 py-1.5 text-xs font-bold border border-slate-200 rounded-lg bg-slate-50"
                    >
                      <option value="PORTRAIT">Dọc (Portrait)</option>
                      <option value="LANDSCAPE">Ngang (Landscape)</option>
                    </select>

                    <div className="h-5 w-px bg-slate-200 mx-1" />

                    {/* Rich Text Basic Formatting */}
                    {editorMode === 'visual' && (
                      <div className="inline-flex items-center gap-0.5 bg-slate-100 p-0.5 rounded-lg">
                        <button type="button" onClick={() => applyFormatCmd('bold')} className="p-1.5 rounded hover:bg-white" title="In đậm"><Bold className="w-3.5 h-3.5" /></button>
                        <button type="button" onClick={() => applyFormatCmd('italic')} className="p-1.5 rounded hover:bg-white" title="In nghiêng"><Italic className="w-3.5 h-3.5" /></button>
                        <button type="button" onClick={() => applyFormatCmd('underline')} className="p-1.5 rounded hover:bg-white" title="Gạch chân"><Underline className="w-3.5 h-3.5" /></button>
                        <button type="button" onClick={() => applyFormatCmd('justifyLeft')} className="p-1.5 rounded hover:bg-white" title="Căn trái"><AlignLeft className="w-3.5 h-3.5" /></button>
                        <button type="button" onClick={() => applyFormatCmd('justifyCenter')} className="p-1.5 rounded hover:bg-white" title="Căn giữa"><AlignCenter className="w-3.5 h-3.5" /></button>
                        <button type="button" onClick={() => applyFormatCmd('justifyRight')} className="p-1.5 rounded hover:bg-white" title="Căn phải"><AlignRight className="w-3.5 h-3.5" /></button>
                      </div>
                    )}

                    {/* Quick Insert: Company Header */}
                    <button
                      type="button"
                      onClick={() => insertHtmlAtCursor(buildCompanyHeaderSnippet())}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-bold bg-blue-50 hover:bg-blue-100 text-[#0056B3] border border-blue-200"
                    >
                      <Building2 className="w-3.5 h-3.5" /> + Chèn Header Công Ty
                    </button>

                    {/* Quick Insert: Field Tokens Dropdown */}
                    <div className="relative">
                      <button
                        type="button"
                        onClick={() => {
                          setShowFieldMenu((v) => !v);
                          setShowSigMenu(false);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-bold bg-violet-50 hover:bg-violet-100 text-violet-800 border border-violet-200"
                      >
                        <Braces className="w-3.5 h-3.5" /> + Chèn Field Dữ Liệu
                      </button>
                      {showFieldMenu && (
                        <div className="absolute left-0 mt-1 w-72 max-h-80 overflow-y-auto bg-white border border-slate-200 rounded-xl shadow-xl p-2 z-30 text-xs space-y-2">
                          <div>
                            <div className="text-[10px] font-black uppercase text-slate-400 px-2 py-1">
                              Trường riêng của mẫu (Bước 1)
                            </div>
                            {fields.map((f) => (
                              <button
                                key={f.key}
                                type="button"
                                onClick={() => {
                                  insertHtmlAtCursor(`{{${f.key}}}`);
                                  setShowFieldMenu(false);
                                }}
                                className="w-full text-left px-2 py-1.5 rounded-lg hover:bg-blue-50 flex items-center justify-between gap-2"
                              >
                                <span className="font-semibold text-slate-800 truncate">{f.label}</span>
                                <code className="text-[10px] text-[#0056B3] font-bold">{`{{${f.key}}}`}</code>
                              </button>
                            ))}
                          </div>
                          <div className="border-t border-slate-100 pt-1">
                            <div className="text-[10px] font-black uppercase text-slate-400 px-2 py-1">
                              Tự động từ Hồ sơ Nhân viên & Hệ thống
                            </div>
                            {SYSTEM_TEMPLATE_TOKENS.map((t) => (
                              <button
                                key={t.token}
                                type="button"
                                onClick={() => {
                                  insertHtmlAtCursor(t.token);
                                  setShowFieldMenu(false);
                                }}
                                className="w-full text-left px-2 py-1.5 rounded-lg hover:bg-slate-50 flex items-center justify-between gap-2"
                              >
                                <span className="text-slate-700">{t.label}</span>
                                <code className="text-[10px] text-violet-700 font-bold">{t.token}</code>
                              </button>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Quick Insert: Signature Block */}
                    <div className="relative">
                      <button
                        type="button"
                        onClick={() => {
                          setShowSigMenu((v) => !v);
                          setShowFieldMenu(false);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-bold bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200"
                      >
                        <PenTool className="w-3.5 h-3.5" /> + Chèn Khối Chữ Ký
                      </button>
                      {showSigMenu && (
                        <div className="absolute left-0 mt-1 w-56 bg-white border border-slate-200 rounded-xl shadow-xl p-1.5 z-30 text-xs space-y-1">
                          {([2, 3, 4] as const).map((cols) => (
                            <button
                              key={cols}
                              type="button"
                              onClick={() => {
                                insertHtmlAtCursor(buildSignatureBlockSnippet(cols));
                                setShowSigMenu(false);
                              }}
                              className="w-full text-left px-3 py-2 rounded-lg hover:bg-emerald-50 font-semibold text-slate-800"
                            >
                              Khối chữ ký {cols} cột cuối trang
                            </button>
                          ))}
                        </div>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={handleRegenerateStarterHtml}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-bold bg-slate-100 hover:bg-slate-200 text-slate-700"
                      title="Tạo tự động trang in mới từ các trường đã cấu hình ở Bước 1"
                    >
                      <Sparkles className="w-3.5 h-3.5 text-amber-600" /> Tạo bố cục tự động
                    </button>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        syncFromVisual();
                        setEditorMode((m) => (m === 'visual' ? 'html' : 'visual'));
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-bold border border-slate-200 bg-white hover:bg-slate-50 text-slate-700"
                    >
                      <Code className="w-3.5 h-3.5" />
                      <span>{editorMode === 'visual' ? 'Mã HTML' : 'Trực quan'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handlePreviewPrint()}
                      disabled={previewLoading}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-bold bg-amber-500 hover:bg-amber-600 text-white"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>{previewLoading ? 'Đang tạo...' : 'Xem Trước Bản In'}</span>
                    </button>
                  </div>
                </div>

                {/* Paper Canvas */}
                <div className="flex-1 overflow-auto p-6 bg-slate-200/70">
                  <div className="text-center text-[11px] font-bold text-slate-500 mb-2">
                    Khung giấy chuẩn: {canvasDimensions.label} — Click trực tiếp vào trang giấy để chỉnh sửa văn bản & chèn biến
                  </div>

                  {editorMode === 'visual' ? (
                    <div
                      className="mx-auto bg-white shadow-xl border border-slate-300 transition-all"
                      style={{
                        width: canvasDimensions.width,
                        minHeight: canvasDimensions.minHeight,
                        padding: paperSize === 'A5' ? '32px' : '48px',
                      }}
                    >
                      <style>{`
                        .wysiwyg-sheet { font-family: 'Times New Roman', serif !important; font-size: ${paperSize === 'A5' ? '12.5px' : '14px'}; line-height: 1.5; color: #0f172a; outline: none; }
                        .wysiwyg-sheet .form-header-table { width: 100%; border-collapse: collapse; border-bottom: 1.5px solid #0f172a; margin-bottom: 10px; }
                        .wysiwyg-sheet .company-name { font-weight: 700; text-transform: uppercase; font-size: 14px; }
                        .wysiwyg-sheet .doc-title { text-align: center; font-size: 19px; font-weight: 700; text-transform: uppercase; margin: 12px 0 4px; }
                        .wysiwyg-sheet .doc-subtitle { text-align: center; font-style: italic; margin-bottom: 10px; }
                        .wysiwyg-sheet .info-grid { width: 100%; border-collapse: collapse; margin-bottom: 10px; }
                        .wysiwyg-sheet .info-grid td { padding: 4px 6px; }
                        .wysiwyg-sheet .section-block { margin: 8px 0; }
                        .wysiwyg-sheet .amount-summary-box { margin: 10px 0; padding: 8px 10px; background: #f8fafc; border: 1px dashed #94a3b8; }
                        .wysiwyg-sheet .signature-table { width: 100%; border-collapse: collapse; margin-top: 18px; }
                        .wysiwyg-sheet .signature-table td { text-align: center; vertical-align: top; padding: 4px; }
                        .wysiwyg-sheet .sig-space { height: 50px; }
                      `}</style>
                      <div
                        ref={visualEditorRef}
                        contentEditable
                        suppressContentEditableWarning
                        onInput={(e) => setPrintHtml((e.currentTarget as HTMLDivElement).innerHTML)}
                        className="wysiwyg-sheet min-h-[400px]"
                      />
                    </div>
                  ) : (
                    <div className="max-w-5xl mx-auto">
                      <textarea
                        ref={htmlTextareaRef}
                        value={printHtml}
                        onChange={(e) => setPrintHtml(e.target.value)}
                        rows={24}
                        className="w-full p-4 rounded-xl border border-slate-300 bg-slate-900 text-emerald-300 font-mono text-xs leading-relaxed focus:outline-none"
                      />
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Footer */}
          <div className="px-5 py-3 border-t border-slate-200 bg-white flex items-center justify-between">
            <div className="text-xs text-slate-500">
              {step === 1 ? 'Bước 1/2: Cấu hình trường nhập liệu động cho biểu mẫu.' : 'Bước 2/2: Thiết kế bố cục bản in A4/A5 & chèn thẻ biến {{...}}.'}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-700 hover:bg-slate-50"
              >
                Hủy bỏ
              </button>
              {step === 1 ? (
                <button
                  type="button"
                  onClick={() => setStep(2)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0056B3] hover:bg-[#004494] text-white text-xs font-bold"
                >
                  <CheckCircle2 className="w-4 h-4" /> Tiếp tục: Thiết kế Trang In →
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => void handleSave()}
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-[#0056B3] hover:bg-[#004494] text-white text-xs font-bold disabled:opacity-50"
                >
                  <Save className="w-4 h-4" />
                  <span>{saving ? 'Đang lưu...' : 'Lưu Biểu Mẫu & Bản In'}</span>
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      <PrintPreviewModal
        isOpen={previewHtml !== null}
        title={`Xem trước bản in — ${title || formCode || 'Biểu mẫu'}`}
        paperSize={paperSize}
        orientation={orientation}
        html={previewHtml || ''}
        onClose={() => setPreviewHtml(null)}
      />
    </>
  );
};
