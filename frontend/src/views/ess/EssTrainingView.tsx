import React, { useState, useEffect, useCallback } from 'react';
import { EmptyState } from '../../components/ui/DesignPrimitives';
import {
  GraduationCap,
  BookOpen,
  CheckCircle2,
  Clock,
  ExternalLink,
  PlayCircle,
  Award,
  RotateCcw,
  Send,
  AlertCircle,
  XCircle,
  FileText,
  Video,
  Link as LinkIcon,
  RefreshCw,
  Eye
} from 'lucide-react';
import { useToast } from '../../context/ToastContext';
import { essTrainingApi } from '../../api/client';
import { formatDateTimeVN } from '../../utils/dateFormat';
import {
  EssQuizLastResult,
  EssQuizQuestion,
  EssQuizSubmitResponse,
  EssTrainingDocument,
  TrainingCategory
} from '../../types';
import { PageHeader } from '../../components/PageHeader';
import { AdminModal } from '../../components/AdminModal';

const CATEGORY_LABELS: Record<TrainingCategory, { label: string; color: string }> = {
  POLICY: { label: 'Nội quy', color: 'bg-rose-50 text-rose-700 border-rose-200' },
  SOP: { label: 'Quy trình SOP', color: 'bg-blue-50 text-blue-700 border-blue-200' },
  SKILL: { label: 'Chuyên môn', color: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  ONBOARDING: { label: 'Hội nhập', color: 'bg-amber-50 text-amber-700 border-amber-200' }
};

export const EssTrainingView: React.FC = () => {
  const toast = useToast();

  const [loading, setLoading] = useState(true);
  const [documents, setDocuments] = useState<EssTrainingDocument[]>([]);
  const [questions, setQuestions] = useState<EssQuizQuestion[]>([]);
  const [lastResult, setLastResult] = useState<EssQuizLastResult | null>(null);

  // Document viewer modal
  const [viewingDoc, setViewingDoc] = useState<EssTrainingDocument | null>(null);

  // Quiz state
  const [quizMode, setQuizMode] = useState<'overview' | 'taking' | 'result'>('overview');
  const [answers, setAnswers] = useState<Record<number, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [submitResult, setSubmitResult] = useState<EssQuizSubmitResponse | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [docsRes, quizRes] = await Promise.all([
        essTrainingApi.getDocuments(),
        essTrainingApi.getQuiz()
      ]);
      setDocuments(docsRes || []);
      setQuestions(quizRes?.questions || []);
      setLastResult(quizRes?.lastResult ?? null);
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Không thể tải dữ liệu đào tạo của bạn.');
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleOpenDocument = async (doc: EssTrainingDocument) => {
    setViewingDoc(doc);
    try {
      await essTrainingApi.markViewed(doc.id);
      setDocuments(prev =>
        prev.map(d => (d.id === doc.id ? { ...d, isViewed: true, lastViewedAt: new Date().toISOString() } : d))
      );
    } catch {
      // Ignore silent tracking error, still allow viewing
    }
  };

  const handleStartQuiz = () => {
    setAnswers({});
    setSubmitResult(null);
    setQuizMode('taking');
  };

  const handleSelectOption = (questionId: number, key: string) => {
    setAnswers(prev => ({ ...prev, [questionId]: key }));
  };

  const handleSubmitQuiz = async () => {
    if (questions.length === 0) return;
    const answeredCount = Object.keys(answers).length;
    if (answeredCount < questions.length) {
      const confirmPartial = window.confirm(
        `Bạn mới trả lời ${answeredCount}/${questions.length} câu hỏi. Bạn có chắc muốn nộp bài ngay?`
      );
      if (!confirmPartial) return;
    }

    setSubmitting(true);
    try {
      const payload = questions.map(q => ({
        questionId: q.id,
        selectedOptionKey: answers[q.id] || ''
      }));
      const res = await essTrainingApi.submitQuiz(payload);
      setSubmitResult(res);
      setLastResult({
        totalQuestions: res.totalQuestions,
        correctCount: res.correctCount,
        scorePercent: res.scorePercent,
        attemptCount: res.attemptCount,
        submittedAt: res.submittedAt
      });
      setQuizMode('result');
      toast.success('Đã nộp bài và cập nhật kết quả lần làm cuối cùng!');
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Lỗi nộp bài trắc nghiệm.');
    } finally {
      setSubmitting(false);
    }
  };

  const viewedCount = documents.filter(d => d.isViewed).length;
  const answeredCount = questions.filter(q => Boolean(answers[q.id])).length;
  const progressPercent = questions.length > 0 ? Math.round((answeredCount * 100) / questions.length) : 0;

  return (
    <div className="admin-page-shell" style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      <PageHeader
        className="admin-page-header"
        icon={GraduationCap}
        title="Đào Tạo & Kiểm Tra Kiến Thức"
        subtitle="Tài liệu hướng dẫn và bài kiểm tra trắc nghiệm được phân quyền tự động theo phòng ban & vị trí của bạn."
        actions={
          <button
            type="button"
            onClick={loadData}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 bg-white text-slate-700 text-sm font-semibold hover:bg-slate-50"
          >
            <RefreshCw size={15} className={loading ? 'animate-spin' : ''} />
            Làm mới
          </button>
        }
      />

      {/* OVERVIEW STATS */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mt-4">
        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-blue-50 text-[#0056B3] flex items-center justify-center shrink-0">
            <BookOpen size={22} />
          </div>
          <div>
            <div className="text-xs font-semibold text-slate-500">Tài liệu đã đọc</div>
            <div className="text-xl font-extrabold text-slate-900">
              {viewedCount} / {documents.length}
            </div>
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
            <Award size={22} />
          </div>
          <div>
            <div className="text-xs font-semibold text-slate-500">Điểm bài test lần cuối</div>
            <div className="text-xl font-extrabold text-slate-900">
              {lastResult ? `${lastResult.scorePercent}%` : 'Chưa làm bài'}
            </div>
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
            <CheckCircle2 size={22} />
          </div>
          <div>
            <div className="text-xs font-semibold text-slate-500">Số lần đã làm bài</div>
            <div className="text-xl font-extrabold text-slate-900">
              {lastResult ? `${lastResult.attemptCount} lần` : '0 lần'}
            </div>
          </div>
        </div>
      </div>

      {/* SECTION 1: TRAINING DOCUMENTS */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <BookOpen size={18} className="text-[#0056B3]" />
            <h2 className="text-base font-bold text-slate-900">Kho Tài liệu Đào tạo của bạn</h2>
          </div>
          <span className="text-xs font-semibold text-slate-500">
            Đã hoàn thành {viewedCount}/{documents.length} tài liệu
          </span>
        </div>

        {documents.length === 0 ? (
          <EmptyState
            icon={BookOpen}
            title="Chưa có tài liệu đào tạo nào được giao"
            description="Khi HCNS hoặc quản lý phát hành tài liệu cho phòng ban/vị trí của bạn, danh sách sẽ hiển thị tại đây."
          />
        ) : (
          <div className="divide-y divide-slate-100">
            {documents.map(doc => {
              const cat = CATEGORY_LABELS[doc.category] || CATEGORY_LABELS.SOP;
              return (
                <div
                  key={doc.id}
                  className="p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-xl bg-blue-50 text-[#0056B3] flex items-center justify-center shrink-0">
                      {doc.fileType === 'VIDEO' ? <Video size={20} /> : doc.fileType === 'LINK' ? <LinkIcon size={20} /> : <FileText size={20} />}
                    </div>
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-bold text-slate-900 text-sm sm:text-base">{doc.title}</span>
                        <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold border ${cat.color}`}>
                          {cat.label}
                        </span>
                        {doc.isMandatory && (
                          <span className="px-2 py-0.5 rounded bg-rose-100 text-rose-700 text-[10px] font-bold">
                            BẮT BUỘC
                          </span>
                        )}
                        {doc.isViewed ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[11px] font-bold">
                            <CheckCircle2 size={12} /> Đã đọc
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200 text-[11px] font-bold">
                            <Clock size={12} /> Chưa đọc
                          </span>
                        )}
                      </div>
                      {doc.description && (
                        <p className="text-xs text-slate-500">{doc.description}</p>
                      )}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleOpenDocument(doc)}
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-[#0056B3] text-white text-xs sm:text-sm font-bold hover:bg-blue-700 shrink-0"
                  >
                    <Eye size={15} /> Xem tài liệu
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* SECTION 2: KNOWLEDGE QUIZ */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Award size={18} className="text-[#0056B3]" />
            <h2 className="text-base font-bold text-slate-900">Bài Test Kiến Thức Trắc Nghiệm</h2>
          </div>
          {quizMode === 'taking' && (
            <span className="text-xs font-bold text-[#0056B3]">
              Đã chọn {answeredCount} / {questions.length} câu ({progressPercent}%)
            </span>
          )}
        </div>

        {/* Mode 1: Overview */}
        {quizMode === 'overview' && (
          <div className="p-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div className="space-y-1.5">
              <div className="text-sm font-bold text-slate-900">
                Tổng số câu hỏi áp dụng cho vị trí của bạn: <span className="text-[#0056B3]">{questions.length} câu</span>
              </div>
              {lastResult ? (
                <div className="text-xs sm:text-sm text-slate-600 space-y-0.5">
                  <p>
                    Kết quả lần làm cuối cùng: <strong className="text-emerald-700">{lastResult.scorePercent}%</strong>{' '}
                    ({lastResult.correctCount}/{lastResult.totalQuestions} câu đúng) • Đã làm {lastResult.attemptCount} lần
                  </p>
                  <p className="text-xs text-slate-400">
                    Nộp lần cuối: {formatDateTimeVN(lastResult.submittedAt)}
                  </p>
                </div>
              ) : (
                <p className="text-xs sm:text-sm text-slate-500">
                  Bạn có thể làm bài nhiều lần; hệ thống sẽ lưu giữ kết quả của lần làm cuối cùng.
                </p>
              )}
            </div>

            {questions.length > 0 && (
              <button
                type="button"
                onClick={handleStartQuiz}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#0056B3] text-white text-sm font-bold hover:bg-blue-700 shadow-sm shrink-0"
              >
                {lastResult ? <RotateCcw size={16} /> : <PlayCircle size={16} />}
                {lastResult ? 'Làm lại bài test' : 'Bắt đầu làm bài'}
              </button>
            )}
          </div>
        )}

        {/* Mode 2: Taking Quiz */}
        {quizMode === 'taking' && (
          <div className="p-5 space-y-5">
            {/* Progress bar */}
            <div className="w-full h-2.5 bg-slate-100 rounded-full overflow-hidden">
              <div
                className="h-full bg-[#0056B3] transition-all duration-300"
                style={{ width: `${progressPercent}%` }}
              />
            </div>

            <div className="space-y-4">
              {questions.map((q, idx) => (
                <div key={q.id} className="rounded-xl border border-slate-200 p-4 space-y-3 bg-slate-50/40">
                  <div className="flex items-start gap-2">
                    <span className="px-2 py-0.5 rounded bg-blue-100 text-[#0056B3] text-xs font-extrabold shrink-0 mt-0.5">
                      Câu {idx + 1}
                    </span>
                    <div className="space-y-1">
                      <p className="font-bold text-slate-900 text-sm sm:text-base">{q.questionText}</p>
                      {q.documentTitle && (
                        <p className="text-xs text-slate-500">Tài liệu ôn tập: {q.documentTitle}</p>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {q.options.map(opt => {
                      const isSelected = answers[q.id] === opt.key;
                      return (
                        <button
                          key={opt.key}
                          type="button"
                          onClick={() => handleSelectOption(q.id, opt.key)}
                          className={`flex items-center gap-2.5 px-3.5 py-2.5 rounded-lg border text-left text-sm transition ${isSelected
                              ? 'bg-blue-50 border-[#0056B3] text-[#0056B3] font-bold shadow-sm'
                              : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                            }`}
                        >
                          <span className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-extrabold shrink-0 ${isSelected ? 'bg-[#0056B3] text-white' : 'bg-slate-100 text-slate-700'
                            }`}>
                            {opt.key}
                          </span>
                          <span className="flex-1">{opt.text}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>

            <div className="flex items-center justify-between pt-2 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setQuizMode('overview')}
                className="px-4 py-2 rounded-lg border border-slate-300 text-slate-700 text-sm font-semibold hover:bg-slate-50"
              >
                Quay lại
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={handleSubmitQuiz}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-600 text-white text-sm font-bold hover:bg-emerald-700 disabled:opacity-60 shadow-sm"
              >
                <Send size={16} />
                {submitting ? 'Đang chấm điểm...' : 'Nộp bài & Chấm điểm'}
              </button>
            </div>
          </div>
        )}

        {/* Mode 3: Result Review */}
        {quizMode === 'result' && submitResult && (
          <div className="p-5 space-y-5">
            <div className={`rounded-xl p-4 border flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${submitResult.scorePercent >= 80
                ? 'bg-emerald-50 border-emerald-200'
                : submitResult.scorePercent >= 50
                  ? 'bg-amber-50 border-amber-200'
                  : 'bg-rose-50 border-rose-200'
              }`}>
              <div className="space-y-1">
                <div className="text-lg font-extrabold text-slate-900">
                  Kết quả: {submitResult.scorePercent}% ({submitResult.correctCount}/{submitResult.totalQuestions} câu đúng)
                </div>
                <p className="text-xs sm:text-sm text-slate-700">
                  {submitResult.message} • Lần làm thứ {submitResult.attemptCount}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleStartQuiz}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0056B3] text-white text-sm font-bold hover:bg-blue-700"
                >
                  <RotateCcw size={15} /> Làm lại bài test
                </button>
                <button
                  type="button"
                  onClick={() => setQuizMode('overview')}
                  className="px-4 py-2 rounded-lg border border-slate-300 bg-white text-slate-700 text-sm font-semibold hover:bg-slate-50"
                >
                  Đóng
                </button>
              </div>
            </div>

            <div className="space-y-3">
              {submitResult.details.map((d, idx) => (
                <div
                  key={d.questionId}
                  className={`rounded-xl border p-4 space-y-2.5 ${d.isCorrect ? 'border-emerald-200 bg-emerald-50/30' : 'border-rose-200 bg-rose-50/30'
                    }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="font-bold text-slate-900 text-sm">
                      Câu {idx + 1}: {d.questionText}
                    </div>
                    {d.isCorrect ? (
                      <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700 shrink-0">
                        <CheckCircle2 size={15} /> Đúng
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-xs font-bold text-rose-700 shrink-0">
                        <XCircle size={15} /> Sai
                      </span>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-xs">
                    {d.options.map(opt => {
                      const isCorrectOpt = opt.key === d.correctOptionKey;
                      const isSelectedOpt = opt.key === d.selectedOptionKey;
                      return (
                        <div
                          key={opt.key}
                          className={`px-3 py-2 rounded-lg border flex items-center gap-2 ${isCorrectOpt
                              ? 'bg-emerald-100/70 border-emerald-300 text-emerald-900 font-bold'
                              : isSelectedOpt && !d.isCorrect
                                ? 'bg-rose-100/70 border-rose-300 text-rose-900 font-semibold'
                                : 'bg-white border-slate-200 text-slate-600'
                            }`}
                        >
                          <span className="font-extrabold">{opt.key}.</span>
                          <span className="flex-1">{opt.text}</span>
                        </div>
                      );
                    })}
                  </div>

                  {d.explanation && (
                    <div className="flex items-start gap-1.5 text-xs text-slate-700 bg-white/80 border border-slate-200 rounded-lg px-3 py-2">
                      <AlertCircle size={14} className="text-amber-600 shrink-0 mt-0.5" />
                      <span><strong>Giải thích:</strong> {d.explanation}</span>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* DOCUMENT VIEWER MODAL */}
      {viewingDoc && (
        <AdminModal
          titleId="ess-doc-viewer"
          title={viewingDoc.title}
          subtitle={viewingDoc.description || 'Tài liệu đào tạo nội bộ'}
          icon={<BookOpen size={20} />}
          maxWidth="900px"
          onClose={() => setViewingDoc(null)}
          footer={
            <>
              <span className="text-xs text-emerald-700 font-semibold inline-flex items-center gap-1">
                <CheckCircle2 size={14} /> Đã ghi nhận lượt đọc tài liệu
              </span>
              <div className="flex items-center gap-2">
                <a
                  href={viewingDoc.fileUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-slate-300 bg-white text-slate-700 text-sm font-semibold hover:bg-slate-50"
                >
                  <ExternalLink size={14} /> Mở tab mới
                </a>
                <button
                  type="button"
                  onClick={() => setViewingDoc(null)}
                  className="px-4 py-2 rounded-lg bg-[#0056B3] text-white text-sm font-bold hover:bg-blue-700"
                >
                  Đóng
                </button>
              </div>
            </>
          }
        >
          {viewingDoc.fileType === 'PDF' ? (
            <iframe
              src={viewingDoc.fileUrl}
              title={viewingDoc.title}
              className="w-full h-[65vh] rounded-lg border border-slate-200"
            />
          ) : viewingDoc.fileType === 'VIDEO' ? (
            <video
              src={viewingDoc.fileUrl}
              controls
              className="w-full max-h-[65vh] rounded-lg bg-black"
            />
          ) : (
            <div className="p-6 text-center space-y-3 bg-slate-50 rounded-xl border border-slate-200">
              <p className="text-sm text-slate-700">
                Nhấn nút bên dưới để mở hoặc tải xuống tài liệu <strong>{viewingDoc.title}</strong>.
              </p>
              <a
                href={viewingDoc.fileUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#0056B3] text-white text-sm font-bold hover:bg-blue-700"
              >
                <ExternalLink size={16} /> Mở tài liệu ({viewingDoc.fileType})
              </a>
            </div>
          )}
        </AdminModal>
      )}
    </div>
  );
};
