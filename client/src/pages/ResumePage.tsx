import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  UploadCloud,
  FileText,
  CheckCircle2,
  AlertCircle,
  Trash2,
  RefreshCw,
  Loader2,
  AlertTriangle,
} from 'lucide-react';
import { api, ApiError } from '../api/client';
import { useToast } from '../context/ToastContext';
import { CareerProfileEditor } from '../components/CareerProfileEditor';
import { ConfirmModal } from '../components/ui/ConfirmModal';
import { ErrorStateCard, LoadingSkeleton } from '../components/ui/StateBanner';
import type { CareerProfileData, ResumeMetadata } from '../types';

type WorkflowState =
  | 'no_resume'
  | 'selected'
  | 'uploading'
  | 'upload_successful'
  | 'processing'
  | 'extraction_successful'
  | 'review_required'
  | 'profile_saved'
  | 'processing_failed'
  | 'upload_failed';

const STATE_LABELS: Record<WorkflowState, { label: string; color: string }> = {
  no_resume: { label: 'No resume uploaded', color: 'bg-slate-100 text-slate-700' },
  selected: { label: 'Resume selected — ready to upload', color: 'bg-indigo-50 text-indigo-700' },
  uploading: { label: 'Uploading resume...', color: 'bg-indigo-50 text-indigo-700' },
  upload_successful: { label: 'Upload successful', color: 'bg-emerald-50 text-emerald-700' },
  processing: { label: 'Processing & extracting sections...', color: 'bg-indigo-50 text-indigo-700' },
  extraction_successful: { label: 'Extraction successful', color: 'bg-emerald-50 text-emerald-700' },
  review_required: { label: 'Review required before saving', color: 'bg-amber-50 text-amber-800' },
  profile_saved: { label: 'Profile saved', color: 'bg-emerald-50 text-emerald-700' },
  processing_failed: { label: 'Processing failed', color: 'bg-rose-50 text-rose-700' },
  upload_failed: { label: 'Upload failed', color: 'bg-rose-50 text-rose-700' },
};

export function ResumePage() {
  const { showToast } = useToast();
  const navigate = useNavigate();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [loading, setLoading] = useState(true);
  const [workflowState, setWorkflowState] = useState<WorkflowState>('no_resume');
  const [activeResume, setActiveResume] = useState<ResumeMetadata | null>(null);
  const [extractedProfile, setExtractedProfile] = useState<CareerProfileData | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [loadError, setLoadError] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);
  const [showReviewEditor, setShowReviewEditor] = useState(false);
  const [confirmRemoveOpen, setConfirmRemoveOpen] = useState(false);
  const [removingResume, setRemovingResume] = useState(false);

  const loadResumeState = async () => {
    setLoading(true);
    setLoadError('');
    try {
      const res = await api.resume.get();
      setActiveResume(res.resume);
      setExtractedProfile(res.extractedProfile);
      setWarnings(res.warnings || []);

      if (!res.resume) {
        setWorkflowState('no_resume');
        setShowReviewEditor(false);
      } else if (res.resume.processingStatus === 'profile_saved') {
        setWorkflowState('profile_saved');
        setShowReviewEditor(false);
      } else {
        setWorkflowState('review_required');
        setShowReviewEditor(true);
      }
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Failed to load resume status.';
      setLoadError(msg);
      showToast(msg, 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadResumeState();
  }, []);

  const MAX_RESUME_BYTES = 4 * 1024 * 1024;

  const handleFileSelect = (file: File | null) => {
    if (!file) return;
    if (file.size > MAX_RESUME_BYTES) {
      setSelectedFile(null);
      setErrorMsg(
        `File size exceeds the 4 MB limit (${(file.size / (1024 * 1024)).toFixed(2)} MB selected). Please compress your PDF or DOCX and try again.`
      );
      setWorkflowState('upload_failed');
      return;
    }
    setErrorMsg('');
    setSelectedFile(file);
    setWorkflowState('selected');
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragActive(false);
    const file = e.dataTransfer.files?.[0] ?? null;
    handleFileSelect(file);
  };

  const handleUpload = async () => {
    if (!selectedFile) return;
    setErrorMsg('');
    setWorkflowState('uploading');

    try {
      // Brief visual progression for clear state feedback
      const uploadPromise = api.resume.upload(selectedFile);
      setTimeout(() => {
        setWorkflowState((prev) => (prev === 'uploading' ? 'processing' : prev));
      }, 300);

      const res = await uploadPromise;
      setWorkflowState('extraction_successful');
      setActiveResume(res.resume);
      setExtractedProfile(res.extractedProfile);
      setWarnings(res.warnings || []);
      setSelectedFile(null);
      if (fileInputRef.current) fileInputRef.current.value = '';

      setWorkflowState('review_required');
      setShowReviewEditor(true);
      showToast('Resume extracted! Please review your details before saving.', 'success');
    } catch (err) {
      if (err instanceof ApiError) {
        setErrorMsg(err.message);
        setWorkflowState(err.stage === 'processing_failed' ? 'processing_failed' : 'upload_failed');
      } else {
        setErrorMsg('Failed to upload resume. Please try again.');
        setWorkflowState('upload_failed');
      }
    }
  };

  const handleRemoveResume = async () => {
    setRemovingResume(true);
    try {
      await api.resume.remove();
      setActiveResume(null);
      setExtractedProfile(null);
      setWarnings([]);
      setSelectedFile(null);
      setShowReviewEditor(false);
      setWorkflowState('no_resume');
      setConfirmRemoveOpen(false);
      showToast('Resume removed. Your saved career profile remains intact.', 'info');
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to remove resume.', 'error');
    } finally {
      setRemovingResume(false);
    }
  };

  const handleConfirmAndSave = async (profileData: CareerProfileData) => {
    setSavingProfile(true);
    try {
      await api.profile.save(profileData, true);
      setWorkflowState('profile_saved');
      setShowReviewEditor(false);
      if (activeResume) {
        setActiveResume({ ...activeResume, processingStatus: 'profile_saved' });
      }
      showToast('Career profile confirmed and saved!', 'success');
      navigate('/profile');
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to save career profile.', 'error');
    } finally {
      setSavingProfile(false);
    }
  };

  if (loading) {
    return <LoadingSkeleton rows={3} />;
  }

  if (loadError) {
    return <ErrorStateCard message={loadError} onRetry={loadResumeState} />;
  }

  const badge = STATE_LABELS[workflowState];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Resume Upload &amp; Extraction</h1>
          <p className="mt-1 text-sm text-slate-500">
            Upload a PDF or DOCX resume to extract structured information into your Careerly profile.
          </p>
        </div>
        <span className={`inline-flex items-center px-3 py-1 rounded-full text-xs font-semibold ${badge.color}`}>
          {badge.label}
        </span>
      </div>

      {/* Error Alert (preserves existing resume & profile) */}
      {errorMsg && (
        <div
          role="alert"
          className="rounded-xl border border-rose-200 bg-rose-50 p-4 flex items-start gap-3 text-sm text-rose-800"
        >
          <AlertCircle className="h-5 w-5 text-rose-600 shrink-0 mt-0.5" />
          <div className="flex-1">
            <p className="font-semibold">
              {workflowState === 'processing_failed' ? 'Resume processing failed' : 'Resume upload failed'}
            </p>
            <p className="mt-0.5">{errorMsg}</p>
            {activeResume && (
              <p className="mt-1 text-xs text-rose-700">
                Your previously saved resume ({activeResume.originalFilename}) and career profile are
                still safely preserved.
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={() => {
              setErrorMsg('');
              setSelectedFile(null);
              setWorkflowState(activeResume ? (activeResume.processingStatus === 'profile_saved' ? 'profile_saved' : 'review_required') : 'no_resume');
            }}
            className="text-xs font-semibold underline hover:no-underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Active Resume Card */}
      {activeResume && (
        <div className="bg-white rounded-xl border border-slate-200 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="h-10 w-10 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
              <FileText className="h-5 w-5" />
            </div>
            <div>
              <p className="text-sm font-semibold text-slate-900">{activeResume.originalFilename}</p>
              <p className="text-xs text-slate-500 mt-0.5">
                {(activeResume.fileSize / 1024).toFixed(1)} KB &middot; Uploaded{' '}
                {new Date(activeResume.uploadDate).toLocaleDateString('en-IN', {
                  day: 'numeric',
                  month: 'short',
                  year: 'numeric',
                })}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {extractedProfile && !showReviewEditor && (
              <button
                type="button"
                onClick={() => setShowReviewEditor(true)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>Review Extracted Data</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setConfirmRemoveOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-50"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>Remove Resume</span>
            </button>
          </div>
        </div>
      )}

      {/* Drag & Drop Upload Box */}
      <div className="bg-white rounded-xl border border-slate-200 p-6">
        <h2 className="text-base font-semibold text-slate-900 mb-3">
          {activeResume ? 'Replace with a Newer Resume' : 'Upload Your Resume'}
        </h2>
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragActive(true);
          }}
          onDragLeave={() => setDragActive(false)}
          onDrop={handleDrop}
          className={`rounded-xl border-2 border-dashed p-8 text-center transition-colors ${
            dragActive
              ? 'border-indigo-500 bg-indigo-50/60'
              : 'border-slate-300 bg-slate-50/50 hover:border-slate-400'
          }`}
        >
          <UploadCloud className="h-10 w-10 text-indigo-500 mx-auto mb-3" />
          <p className="text-sm font-medium text-slate-800">
            Drag and drop your resume here, or{' '}
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="text-indigo-600 font-semibold hover:underline"
            >
              browse your device
            </button>
          </p>
          <p className="mt-1 text-xs text-slate-500">Supported formats: PDF (.pdf) and Word (.docx) up to 4 MB</p>

          <input
            ref={fileInputRef}
            type="file"
            accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
            onChange={(e) => handleFileSelect(e.target.files?.[0] ?? null)}
            className="hidden"
          />

          {selectedFile && (
            <div className="mt-5 inline-flex flex-col sm:flex-row items-center gap-3 rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-sm shadow-sm">
              <div className="flex items-center gap-2 text-slate-800">
                <FileText className="h-4 w-4 text-indigo-600" />
                <span className="font-medium">{selectedFile.name}</span>
                <span className="text-xs text-slate-500">
                  ({(selectedFile.size / 1024).toFixed(1)} KB)
                </span>
              </div>
              <button
                type="button"
                disabled={workflowState === 'uploading' || workflowState === 'processing'}
                onClick={handleUpload}
                className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
              >
                {workflowState === 'uploading' || workflowState === 'processing' ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    <span>{workflowState === 'uploading' ? 'Uploading...' : 'Processing...'}</span>
                  </>
                ) : (
                  <span>{activeResume ? 'Upload & Replace' : 'Upload & Extract'}</span>
                )}
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Review & Edit Extracted Information */}
      {showReviewEditor && extractedProfile && (
        <div className="space-y-4 pt-2">
          <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-4 flex items-start gap-3">
            <AlertTriangle className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" />
            <div className="text-sm text-amber-900">
              <p className="font-semibold">Review extracted information before saving</p>
              <p className="mt-0.5 text-amber-800">
                Resume parsing is not 100% infallible. Verify each section, add any missing details,
                remove anything inaccurate, and click <strong>Confirm &amp; Save Career Profile</strong>.
              </p>
              {warnings.length > 0 && (
                <ul className="mt-2 list-disc list-inside text-xs text-amber-800 space-y-0.5">
                  {warnings.map((w) => (
                    <li key={w}>{w}</li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          <CareerProfileEditor
            initialProfile={extractedProfile}
            mode="review"
            saving={savingProfile}
            onSave={handleConfirmAndSave}
          />
        </div>
      )}

      {workflowState === 'profile_saved' && !showReviewEditor && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 flex items-center gap-3 text-sm text-emerald-900">
          <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0" />
          <span>
            Your extracted resume information has been reviewed and saved to your Career Profile.
          </span>
        </div>
      )}

      <ConfirmModal
        open={confirmRemoveOpen}
        title="Remove active resume?"
        description="This removes the uploaded resume file from storage. Your saved Career Profile remains intact, and you can upload a newer resume anytime."
        confirmLabel="Remove Resume"
        destructive
        busy={removingResume}
        onConfirm={handleRemoveResume}
        onCancel={() => setConfirmRemoveOpen(false)}
      />
    </div>
  );
}
