import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  Clock,
  CreditCard,
  DatabaseBackup,
  Download,
  FileDown,
  Headphones,
  Info,
  Lock,
  LogOut,
  Pencil,
  Plus,
  Printer,
  RefreshCw,
  Search,
  Share2,
  Trash2,
  Upload,
  UserPlus,
  X,
} from 'lucide-react';
import {
  createDefaultTemplate,
  getSubscriptionAccessState,
} from '../defaults';
import {
  AuthUser,
  CardElementId,
  CardTemplateConfig,
  CustomerRecord,
  ElementStyle,
  FormFieldsConfig,
  RestoreBackupSummary,
  SchoolBatch,
  StudentRecord,
  SupportTicket,
  SupportTicketStatus,
  TextAlign,
} from '../types';
import { compressImageFile, renderCardToPngDataUrl } from '../utils/imageHelper';
import { parseApiJson } from '../utils/apiClient';
import { startRazorpayPlanCheckout } from '../utils/razorpayCheckout';
import { DesignInspector, InspectorTab } from './DesignInspector';
import { FormattingRibbon } from './FormattingRibbon';
import { IdCardPreview } from './IdCardPreview';
import { ImportWorkspace } from './ImportWorkspace';
import { CustomersWorkspace } from './OperationsWorkspaces';
import { PrintSheetModal } from './PrintSheetModal';
import { ShareModal } from './ShareModal';
import { SubscriptionPlansWorkspace } from './SubscriptionPlansWorkspace';
import { SupportDeskWorkspace } from './SupportDeskWorkspace';
import { SupportModal } from './SupportModal';
import { TeacherPortal } from './TeacherPortal';

interface EditorStudioProps {
  token: string;
  user: AuthUser;
  supportPhone: string;
  platformNotice: string;
  onUserUpdated: (user: AuthUser) => void;
  onLogout: () => void;
  onSessionExpired: () => void;
}

type StudioTab = 'customers' | 'import' | 'students' | 'studio' | 'plans' | 'support';

const SAMPLE_PREVIEW_STUDENT: StudentRecord = {
  id: 'preview_sample',
  fullName: 'Sample Student Name',
  className: 'Grade 10 - A',
  rollNumber: 'ID-2026-001',
  fatherName: 'Sample Father Name',
  motherName: 'Sample Mother Name',
  dob: '2010-05-12',
  bloodGroup: 'O+',
  phone: '+1 (555) 010-9900',
  address: '100 Academic Way',
  photoUrl: '',
  submittedBy: 'Studio Preview',
  updatedAt: new Date().toISOString(),
};

export const EditorStudio: React.FC<EditorStudioProps> = ({
  token,
  user,
  supportPhone,
  platformNotice,
  onUserUpdated,
  onLogout,
  onSessionExpired,
}) => {
  const studioName = user.businessName || user.fullName;
  const [batches, setBatches] = useState<SchoolBatch[]>([]);
  const [activeBatchId, setActiveBatchId] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [workspaceView, setWorkspaceView] = useState<StudioTab>('studio');
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>('background');
  const [selectedElement, setSelectedElement] = useState<CardElementId>('studentName');
  const [activeStudentId, setActiveStudentId] = useState<string>('');
  const [cardScale, setCardScale] = useState<number>(1);
  const [undoStack, setUndoStack] = useState<CardTemplateConfig[]>([]);

  const [customers, setCustomers] = useState<CustomerRecord[]>([]);
  const [customersLoading, setCustomersLoading] = useState(true);
  const [dataLoadError, setDataLoadError] = useState('');
  const [backupBusy, setBackupBusy] = useState(false);
  const [backupNotice, setBackupNotice] = useState('');
  const [hasUnbackedChanges, setHasUnbackedChanges] = useState(false);
  const [batchReminder, setBatchReminder] = useState<{
    schoolName: string;
    batchName: string;
  } | null>(null);
  const [logoutPromptOpen, setLogoutPromptOpen] = useState(false);
  const [logoutBusy, setLogoutBusy] = useState(false);
  const [noticeDismissed, setNoticeDismissed] = useState(false);
  const [nowTick, setNowTick] = useState(() => Date.now());
  const [trialLockoutModalOpen, setTrialLockoutModalOpen] = useState(false);
  const [lockoutPayBusy, setLockoutPayBusy] = useState<'monthly' | 'yearly' | null>(null);
  const [lockoutPayStatus, setLockoutPayStatus] = useState('');
  const [lockoutPayMessage, setLockoutPayMessage] = useState<{
    type: 'error' | 'info';
    text: string;
  } | null>(null);
  const expiredAutoShownRef = useRef(false);

  const [shareOpen, setShareOpen] = useState(false);
  const [printOpen, setPrintOpen] = useState(false);
  const [supportModalOpen, setSupportModalOpen] = useState(false);
  const [supportTickets, setSupportTickets] = useState<SupportTicket[]>([]);
  const [ticketsLoading, setTicketsLoading] = useState(false);
  const [teacherPreviewToken, setTeacherPreviewToken] = useState<string | null>(null);

  const [creatingBatch, setCreatingBatch] = useState(false);
  const [batchCreateError, setBatchCreateError] = useState('');
  const [newSchoolName, setNewSchoolName] = useState('');
  const [newBatchName, setNewBatchName] = useState('Annual Student ID Batch');
  const [newAcademicYear, setNewAcademicYear] = useState('2026–2027');

  const [addingStudent, setAddingStudent] = useState(false);
  const [newStudentForm, setNewStudentForm] = useState({
    fullName: '',
    className: '',
    rollNumber: '',
    fatherName: '',
    motherName: '',
    dob: '',
    bloodGroup: '',
    phone: '',
    address: '',
  });

  const [editingStudent, setEditingStudent] = useState<StudentRecord | null>(null);
  const [savingStudentEdit, setSavingStudentEdit] = useState(false);

  const [rosterSearch, setRosterSearch] = useState('');
  const [photoFilter, setPhotoFilter] = useState<'all' | 'with_photo' | 'missing_photo'>('all');
  const [saveState, setSaveState] = useState<'saved' | 'saving' | 'error'>('saved');
  const [downloadingSingle, setDownloadingSingle] = useState(false);

  const saveTimerRef = useRef<number | null>(null);

  const authHeaders = useMemo(
    () => ({
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    }),
    [token]
  );

  const fetchWithRetry = useCallback(
    async (url: string, attempts = 3): Promise<Response> => {
      let lastErr: unknown = null;
      for (let i = 0; i < attempts; i++) {
        try {
          const res = await fetch(url, { headers: authHeaders });
          if (res.status < 500 || i === attempts - 1) {
            return res;
          }
        } catch (err) {
          lastErr = err;
          if (i === attempts - 1) throw err;
        }
        await new Promise((r) => window.setTimeout(r, 350 * (i + 1)));
      }
      throw lastErr instanceof Error ? lastErr : new Error('Network request failed.');
    },
    [authHeaders]
  );

  const fetchBatches = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      try {
        const res = await fetchWithRetry('/api/studio/batches');
        if (res.status === 401) {
          onSessionExpired();
          return;
        }
        const body = await parseApiJson<{ batches?: SchoolBatch[]; error?: string }>(res);
        if (!res.ok) {
          throw new Error(body.error || 'Unable to load school batches.');
        }
        const list: SchoolBatch[] = body.batches || [];
        setDataLoadError('');
        setBatches((prev) => {
          if (silent && prev.length > 0) {
            return list.map((srv) => {
              const local = prev.find((p) => p.id === srv.id);
              if (local && saveTimerRef.current !== null && srv.id === activeBatchId) {
                return { ...srv, template: local.template };
              }
              return srv;
            });
          }
          return list;
        });
        setActiveBatchId((curr) =>
          curr && list.some((b) => b.id === curr) ? curr : list[0]?.id || ''
        );
      } catch (err) {
        if (!silent) {
          setDataLoadError(
            err instanceof Error
              ? err.message
              : 'Unable to load workspace data. Please retry.'
          );
        }
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [fetchWithRetry, onSessionExpired, activeBatchId]
  );

  const fetchSupportTickets = useCallback(
    async (silent = false) => {
      if (!silent) setTicketsLoading(true);
      try {
        const res = await fetchWithRetry('/api/studio/support/tickets');
        if (res.status === 401) {
          onSessionExpired();
          return;
        }
        if (res.ok) {
          const body = await res.json();
          setSupportTickets(body.tickets || []);
        }
      } catch {
        // non-blocking background fetch
      } finally {
        if (!silent) setTicketsLoading(false);
      }
    },
    [fetchWithRetry, onSessionExpired]
  );

  const fetchCustomers = useCallback(
    async (silent = false) => {
      if (!silent) setCustomersLoading(true);
      try {
        const res = await fetchWithRetry('/api/customers');
        if (res.status === 401) {
          onSessionExpired();
          return;
        }
        const data = await parseApiJson<{ customers?: CustomerRecord[]; error?: string }>(res);
        if (!res.ok) {
          throw new Error(data.error || 'Unable to load customer records.');
        }
        setCustomers(data.customers || []);
      } catch (err) {
        if (!silent) {
          setDataLoadError((prev) =>
            prev || (err instanceof Error ? err.message : 'Unable to load customer records.')
          );
        }
      } finally {
        if (!silent) setCustomersLoading(false);
      }
    },
    [fetchWithRetry, onSessionExpired]
  );

  useEffect(() => {
    fetchBatches();
    fetchSupportTickets();
    fetchCustomers();
  }, [fetchBatches, fetchSupportTickets, fetchCustomers]);

  useEffect(() => {
    const interval = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        fetchBatches(true);
        fetchSupportTickets(true);
        fetchCustomers(true);
      }
    }, 10000);
    return () => window.clearInterval(interval);
  }, [fetchBatches, fetchSupportTickets, fetchCustomers]);

  useEffect(() => {
    const timer = window.setInterval(() => setNowTick(Date.now()), 30000);
    return () => window.clearInterval(timer);
  }, []);

  const accessState = useMemo(
    () => getSubscriptionAccessState(user, nowTick),
    [user, nowTick]
  );

  useEffect(() => {
    if (accessState.isExpired) {
      if (!expiredAutoShownRef.current) {
        expiredAutoShownRef.current = true;
        setTrialLockoutModalOpen(true);
      }
    } else {
      expiredAutoShownRef.current = false;
      setTrialLockoutModalOpen(false);
    }
  }, [accessState.isExpired]);

  const handleTrialExpiredResponse = useCallback(() => {
    onUserUpdated({ ...user, planStatus: 'expired' });
    setTrialLockoutModalOpen(true);
  }, [onUserUpdated, user]);

  const handleLockoutRazorpaySubscribe = async (planId: 'monthly' | 'yearly') => {
    setLockoutPayBusy(planId);
    setLockoutPayStatus('Preparing Order...');
    setLockoutPayMessage(null);
    try {
      const result = await startRazorpayPlanCheckout({
        planId,
        token,
        user,
        onSessionExpired,
        onStageChange: (stage) => {
          if (stage === 'creating_order') setLockoutPayStatus('Preparing Order...');
          else if (stage === 'awaiting_payment') setLockoutPayStatus('Checkout Open...');
          else if (stage === 'verifying') setLockoutPayStatus('Verifying Payment...');
        },
      });

      if (result.outcome === 'activated') {
        onUserUpdated(result.user);
        setTrialLockoutModalOpen(false);
        setBackupNotice(result.message);
      } else if (result.outcome === 'cancelled') {
        setLockoutPayMessage({ type: 'info', text: result.message });
      } else if (result.outcome === 'not_configured') {
        setLockoutPayMessage({ type: 'info', text: result.message });
      } else if (result.outcome === 'failed') {
        setLockoutPayMessage({ type: 'error', text: result.message });
      }
    } finally {
      setLockoutPayBusy(null);
      setLockoutPayStatus('');
    }
  };

  useEffect(() => {
    if (!hasUnbackedChanges) return;
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [hasUnbackedChanges]);

  const apiMutate = useCallback(
    async <T,>(url: string, method: 'POST' | 'PATCH' | 'DELETE', payload?: unknown): Promise<T> => {
      if (accessState.isExpired) {
        setTrialLockoutModalOpen(true);
        throw new Error('1-Day Trial Expired — Subscribe to Continue ($13/mo or $116/yr).');
      }
      const res = await fetch(url, {
        method,
        headers: authHeaders,
        body: payload !== undefined ? JSON.stringify(payload) : undefined,
      });
      if (res.status === 401) {
        onSessionExpired();
        throw new Error('Session expired. Please sign in again.');
      }
      const data = await parseApiJson<{ code?: string; error?: string }>(res).catch(() => ({
        code: undefined,
        error: undefined,
      }));
      if (res.status === 403 && data?.code === 'TRIAL_EXPIRED') {
        handleTrialExpiredResponse();
        throw new Error(data.error || '1-Day Trial Expired — Subscribe to Continue ($13/mo or $116/yr).');
      }
      if (!res.ok) {
        throw new Error(data.error || 'Request failed.');
      }
      return data as T;
    },
    [accessState.isExpired, authHeaders, handleTrialExpiredResponse, onSessionExpired]
  );

  const handleCreateCustomer = async (
    payload: Omit<CustomerRecord, 'id' | 'userId' | 'createdAt' | 'updatedAt'>
  ) => {
    const data = await apiMutate<{ customer: CustomerRecord }>('/api/customers', 'POST', payload);
    setCustomers((prev) => [data.customer, ...prev]);
    setHasUnbackedChanges(true);
  };

  const handleUpdateCustomer = async (
    id: string,
    payload: Omit<CustomerRecord, 'id' | 'userId' | 'createdAt' | 'updatedAt'>
  ) => {
    const data = await apiMutate<{ customer: CustomerRecord }>(
      `/api/customers/${encodeURIComponent(id)}`,
      'PATCH',
      payload
    );
    setCustomers((prev) => prev.map((c) => (c.id === id ? data.customer : c)));
    setHasUnbackedChanges(true);
  };

  const handleDeleteCustomer = async (id: string) => {
    await apiMutate(`/api/customers/${encodeURIComponent(id)}`, 'DELETE');
    setCustomers((prev) => prev.filter((c) => c.id !== id));
    setHasUnbackedChanges(true);
  };

  const handleUpdateSupportTicket = async (
    ticketId: string,
    patch: { status?: SupportTicketStatus; studioNote?: string }
  ) => {
    const res = await fetch(`/api/studio/support/tickets/${encodeURIComponent(ticketId)}`, {
      method: 'PATCH',
      headers: authHeaders,
      body: JSON.stringify(patch),
    });
    if (res.status === 401) {
      onSessionExpired();
      return;
    }
    if (res.ok) {
      const body = await res.json();
      const updated = body.ticket as SupportTicket;
      setSupportTickets((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
    }
  };

  const handleDeleteSupportTicket = async (ticketId: string) => {
    const res = await fetch(`/api/studio/support/tickets/${encodeURIComponent(ticketId)}`, {
      method: 'DELETE',
      headers: authHeaders,
    });
    if (res.status === 401) {
      onSessionExpired();
      return;
    }
    if (res.ok) {
      setSupportTickets((prev) => prev.filter((t) => t.id !== ticketId));
    }
  };

  const activeBatch = useMemo(
    () => batches.find((b) => b.id === activeBatchId) || batches[0] || null,
    [batches, activeBatchId]
  );

  useEffect(() => {
    if (!activeBatch) return;
    if (!activeStudentId || !activeBatch.students.some((s) => s.id === activeStudentId)) {
      setActiveStudentId(activeBatch.students[0]?.id || '');
    }
    setUndoStack([]);
  }, [activeBatch?.id]);

  const activeStudent = useMemo(() => {
    if (!activeBatch) return SAMPLE_PREVIEW_STUDENT;
    return (
      activeBatch.students.find((s) => s.id === activeStudentId) ||
      activeBatch.students[0] ||
      SAMPLE_PREVIEW_STUDENT
    );
  }, [activeBatch, activeStudentId]);

  const activeStudentIndex = useMemo(() => {
    if (!activeBatch || !activeStudent) return -1;
    return activeBatch.students.findIndex((s) => s.id === activeStudent.id);
  }, [activeBatch, activeStudent]);

  const persistBatchPatch = useCallback(
    async (batchId: string, patch: Record<string, unknown>) => {
      setSaveState('saving');
      try {
        const res = await fetch(`/api/studio/batches/${encodeURIComponent(batchId)}`, {
          method: 'PATCH',
          headers: authHeaders,
          body: JSON.stringify(patch),
        });
        if (res.status === 401) {
          onSessionExpired();
          return;
        }
        if (res.status === 403) {
          const errBody = await res.json().catch(() => ({}));
          if (errBody?.code === 'TRIAL_EXPIRED') {
            handleTrialExpiredResponse();
          }
          setSaveState('error');
          return;
        }
        if (!res.ok) throw new Error('Save failed');
        setSaveState('saved');
        setHasUnbackedChanges(true);
      } catch {
        setSaveState('error');
      }
    },
    [authHeaders, handleTrialExpiredResponse, onSessionExpired]
  );

  const scheduleTemplateSave = useCallback(
    (batchId: string, nextTemplate: CardTemplateConfig) => {
      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
      }
      setSaveState('saving');
      saveTimerRef.current = window.setTimeout(() => {
        saveTimerRef.current = null;
        persistBatchPatch(batchId, { template: nextTemplate });
      }, 650);
    },
    [persistBatchPatch]
  );

  const updateTemplate = useCallback(
    (updater: (prev: CardTemplateConfig) => CardTemplateConfig, recordUndo = true) => {
      if (accessState.isExpired) {
        setTrialLockoutModalOpen(true);
        return;
      }
      if (!activeBatch) return;
      const prevTemplate = activeBatch.template;
      const nextTemplate = updater(prevTemplate);
      if (recordUndo) {
        setUndoStack((s) => [...s.slice(-24), prevTemplate]);
      }
      setBatches((prev) =>
        prev.map((b) => (b.id === activeBatch.id ? { ...b, template: nextTemplate } : b))
      );
      scheduleTemplateSave(activeBatch.id, nextTemplate);
    },
    [accessState.isExpired, activeBatch, scheduleTemplateSave]
  );

  const handleUndo = () => {
    if (!activeBatch || undoStack.length === 0) return;
    const previous = undoStack[undoStack.length - 1];
    setUndoStack((s) => s.slice(0, -1));
    setBatches((prev) =>
      prev.map((b) => (b.id === activeBatch.id ? { ...b, template: previous } : b))
    );
    scheduleTemplateSave(activeBatch.id, previous);
  };

  const handleUpdateElement = (id: CardElementId, patch: Partial<ElementStyle>) => {
    updateTemplate((prev) => ({
      ...prev,
      elements: {
        ...prev.elements,
        [id]: { ...prev.elements[id], ...patch },
      },
    }));
  };

  const handleAlignMedia = (id: 'studentPhoto' | 'schoolLogo' | 'qrCode', align: TextAlign) => {
    updateTemplate((prev) => {
      if (id === 'studentPhoto') {
        return { ...prev, photo: { ...prev.photo, align } };
      }
      if (id === 'schoolLogo') {
        return { ...prev, header: { ...prev.header, logoAlign: align } };
      }
      return { ...prev, qrCode: { ...prev.qrCode, align } };
    });
  };

  const handleUpdateBatchMeta = (patch: {
    schoolName?: string;
    batchName?: string;
    academicYear?: string;
    teacherInstructions?: string;
    formFields?: FormFieldsConfig;
  }) => {
    if (accessState.isExpired) {
      setTrialLockoutModalOpen(true);
      return;
    }
    if (!activeBatch) return;
    setBatches((prev) =>
      prev.map((b) => (b.id === activeBatch.id ? { ...b, ...patch } : b))
    );
    if (saveTimerRef.current !== null) window.clearTimeout(saveTimerRef.current);
    setSaveState('saving');
    saveTimerRef.current = window.setTimeout(() => {
      saveTimerRef.current = null;
      persistBatchPatch(activeBatch.id, patch);
    }, 650);
  };

  const handleCreateBatch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (accessState.isExpired) {
      setTrialLockoutModalOpen(true);
      return;
    }
    if (!newSchoolName.trim()) return;
    setBatchCreateError('');
    const res = await fetch('/api/studio/batches', {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        schoolName: newSchoolName.trim(),
        batchName: newBatchName.trim() || 'Annual ID Batch',
        academicYear: newAcademicYear.trim() || '2026–2027',
      }),
    });
    if (res.status === 401) {
      onSessionExpired();
      return;
    }
    const body = await res.json().catch(() => ({}));
    if (res.status === 403 && body?.code === 'TRIAL_EXPIRED') {
      handleTrialExpiredResponse();
      return;
    }
    if (res.ok) {
      const created = body.batch as SchoolBatch;
      setBatches((prev) => [created, ...prev]);
      setActiveBatchId(created.id);
      setCreatingBatch(false);
      setNewSchoolName('');
      setHasUnbackedChanges(true);
      setBatchReminder({
        schoolName: created.schoolName,
        batchName: created.batchName,
      });
    } else {
      setBatchCreateError(body.error || 'Unable to create batch.');
    }
  };

  const handleDeleteBatch = async (batchId: string) => {
    if (accessState.isExpired) {
      setTrialLockoutModalOpen(true);
      return;
    }
    const res = await fetch(`/api/studio/batches/${encodeURIComponent(batchId)}`, {
      method: 'DELETE',
      headers: authHeaders,
    });
    if (res.status === 403) {
      const errBody = await res.json().catch(() => ({}));
      if (errBody?.code === 'TRIAL_EXPIRED') {
        handleTrialExpiredResponse();
        return;
      }
    }
    if (res.ok) {
      setBatches((prev) => {
        const next = prev.filter((b) => b.id !== batchId);
        if (activeBatchId === batchId) {
          setActiveBatchId(next[0]?.id || '');
        }
        return next;
      });
      setHasUnbackedChanges(true);
    }
  };

  const handleTogglePause = async () => {
    if (accessState.isExpired) {
      setTrialLockoutModalOpen(true);
      return;
    }
    if (!activeBatch) return;
    const nextPaused = !activeBatch.formPaused;
    setBatches((prev) =>
      prev.map((b) => (b.id === activeBatch.id ? { ...b, formPaused: nextPaused } : b))
    );
    await persistBatchPatch(activeBatch.id, { formPaused: nextPaused });
  };

  const handleRegenerateToken = async () => {
    if (accessState.isExpired) {
      setTrialLockoutModalOpen(true);
      return;
    }
    if (!activeBatch) return;
    const res = await fetch(`/api/studio/batches/${encodeURIComponent(activeBatch.id)}`, {
      method: 'PATCH',
      headers: authHeaders,
      body: JSON.stringify({ regenerateToken: true }),
    });
    if (res.status === 403) {
      const errBody = await res.json().catch(() => ({}));
      if (errBody?.code === 'TRIAL_EXPIRED') {
        handleTrialExpiredResponse();
        return;
      }
    }
    if (res.ok) {
      const body = await res.json();
      setBatches((prev) =>
        prev.map((b) => (b.id === activeBatch.id ? (body.batch as SchoolBatch) : b))
      );
      setHasUnbackedChanges(true);
    }
  };

  const handleAddStudentDirectly = async (e: React.FormEvent) => {
    e.preventDefault();
    if (accessState.isExpired) {
      setTrialLockoutModalOpen(true);
      return;
    }
    if (!activeBatch) return;
    const res = await fetch(
      `/api/studio/batches/${encodeURIComponent(activeBatch.id)}/students`,
      {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({ ...newStudentForm, submittedBy: studioName }),
      }
    );
    if (res.status === 403) {
      const errBody = await res.json().catch(() => ({}));
      if (errBody?.code === 'TRIAL_EXPIRED') {
        handleTrialExpiredResponse();
        return;
      }
    }
    if (res.ok) {
      const body = await res.json();
      const created = body.student as StudentRecord;
      setBatches((prev) =>
        prev.map((b) =>
          b.id === activeBatch.id ? { ...b, students: [created, ...b.students] } : b
        )
      );
      setActiveStudentId(created.id);
      setHasUnbackedChanges(true);
      setNewStudentForm({
        fullName: '',
        className: '',
        rollNumber: '',
        fatherName: '',
        motherName: '',
        dob: '',
        bloodGroup: '',
        phone: '',
        address: '',
      });
      setAddingStudent(false);
    }
  };

  const handleSaveStudentEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (accessState.isExpired) {
      setTrialLockoutModalOpen(true);
      return;
    }
    if (!activeBatch || !editingStudent) return;
    setSavingStudentEdit(true);
    try {
      const res = await fetch(
        `/api/studio/batches/${encodeURIComponent(activeBatch.id)}/students/${encodeURIComponent(editingStudent.id)}`,
        {
          method: 'PATCH',
          headers: authHeaders,
          body: JSON.stringify(editingStudent),
        }
      );
      if (res.status === 401) {
        onSessionExpired();
        return;
      }
      if (res.status === 403) {
        const errBody = await res.json().catch(() => ({}));
        if (errBody?.code === 'TRIAL_EXPIRED') {
          handleTrialExpiredResponse();
          return;
        }
      }
      if (res.ok) {
        const body = await res.json();
        const updated = body.student as StudentRecord;
        setBatches((prev) =>
          prev.map((b) =>
            b.id === activeBatch.id
              ? { ...b, students: b.students.map((s) => (s.id === updated.id ? updated : s)) }
              : b
          )
        );
        setHasUnbackedChanges(true);
        setEditingStudent(null);
      }
    } finally {
      setSavingStudentEdit(false);
    }
  };

  const handleDeleteStudent = async (studentId: string) => {
    if (accessState.isExpired) {
      setTrialLockoutModalOpen(true);
      return;
    }
    if (!activeBatch) return;
    const res = await fetch(
      `/api/studio/batches/${encodeURIComponent(activeBatch.id)}/students/${encodeURIComponent(studentId)}`,
      { method: 'DELETE', headers: authHeaders }
    );
    if (res.status === 403) {
      const errBody = await res.json().catch(() => ({}));
      if (errBody?.code === 'TRIAL_EXPIRED') {
        handleTrialExpiredResponse();
        return;
      }
    }
    if (res.ok) {
      setBatches((prev) =>
        prev.map((b) =>
          b.id === activeBatch.id
            ? { ...b, students: b.students.filter((s) => s.id !== studentId) }
            : b
        )
      );
      setHasUnbackedChanges(true);
    }
  };

  const handleDownloadSinglePng = async () => {
    if (!activeBatch) return;
    setDownloadingSingle(true);
    try {
      const url = await renderCardToPngDataUrl(activeBatch.template, activeStudent);
      const a = document.createElement('a');
      const safeName = `${activeStudent.rollNumber}_${activeStudent.fullName}`
        .replace(/[^a-zA-Z0-9_-]+/g, '_')
        .slice(0, 60);
      a.download = `${safeName}_ID.png`;
      a.href = url;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    } finally {
      setDownloadingSingle(false);
    }
  };

  const handleExportCsv = () => {
    if (!activeBatch) return;
    const headers = [
      'Full Name',
      'Class/Grade',
      'ID/Roll Number',
      'Father Name',
      'Mother Name',
      'Date of Birth',
      'Blood Group',
      'Guardian Phone',
      'Address',
      'Photo Attached',
      'Submitted By',
    ];
    const escapeCsv = (val: string) => `"${(val || '').replace(/"/g, '""')}"`;
    const rows = activeBatch.students.map((s) =>
      [
        s.fullName,
        s.className,
        s.rollNumber,
        s.fatherName,
        s.motherName,
        s.dob,
        s.bloodGroup,
        s.phone,
        s.address,
        s.photoUrl ? 'Yes' : 'No',
        s.submittedBy,
      ]
        .map(escapeCsv)
        .join(',')
    );
    const csv = '\uFEFF' + [headers.join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${activeBatch.schoolName.replace(/[^a-zA-Z0-9]+/g, '_')}_Roster.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleExportCustomersCsv = () => {
    const headers = ['Customer Name', 'Organization', 'Email', 'Phone', 'Address', 'Status', 'Notes'];
    const esc = (v: string) => `"${(v || '').replace(/"/g, '""')}"`;
    const rows = customers.map((c) =>
      [c.fullName, c.company, c.email, c.phone, c.address, c.status, c.notes].map(esc).join(',')
    );
    const blob = new Blob(['\uFEFF' + [headers.join(','), ...rows].join('\n')], {
      type: 'text/csv;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'cardcraft-customers.csv';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleDownloadFullBackup = async () => {
    setBackupBusy(true);
    setBackupNotice('');
    try {
      const res = await fetch('/api/studio/backup', { headers: authHeaders });
      if (res.status === 401) {
        onSessionExpired();
        return;
      }
      const data = await parseApiJson<{ backup?: unknown; lastBackupAt?: string; error?: string }>(
        res
      );
      if (!res.ok) {
        throw new Error(data.error || 'Unable to generate backup.');
      }
      const dateStr = new Date().toISOString().slice(0, 10);
      const blob = new Blob([JSON.stringify(data.backup, null, 2)], {
        type: 'application/json',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `cardcraft-backup-${dateStr}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);

      if (data.lastBackupAt) {
        onUserUpdated({ ...user, lastBackupAt: data.lastBackupAt });
      }
      setHasUnbackedChanges(false);
      setBatchReminder(null);
      setBackupNotice(`Backup downloaded (cardcraft-backup-${dateStr}.json).`);
    } catch (err) {
      setDataLoadError(err instanceof Error ? err.message : 'Unable to generate backup.');
    } finally {
      setBackupBusy(false);
    }
  };

  const handleBackupAndLogout = async () => {
    setLogoutBusy(true);
    try {
      await handleDownloadFullBackup();
    } finally {
      setLogoutBusy(false);
      setLogoutPromptOpen(false);
      onLogout();
    }
  };

  const handleBackupRestored = (summary: RestoreBackupSummary) => {
    setBatches(summary.batches);
    setCustomers(summary.customers);
    setActiveBatchId(summary.batches[0]?.id || '');
    setActiveStudentId(summary.batches[0]?.students[0]?.id || '');
    setHasUnbackedChanges(false);
    setBatchReminder(null);
    onUserUpdated({ ...user, lastBackupAt: summary.lastBackupAt });
    setBackupNotice(
      `Restored ${summary.batchesRestored} batches, ${summary.studentsRestored} students, and ${summary.customersRestored} customers.`
    );
  };

  const filteredRoster = useMemo(() => {
    if (!activeBatch) return [];
    const q = rosterSearch.trim().toLowerCase();
    return activeBatch.students.filter((s) => {
      if (photoFilter === 'with_photo' && !s.photoUrl) return false;
      if (photoFilter === 'missing_photo' && s.photoUrl) return false;
      if (!q) return true;
      return (
        s.fullName.toLowerCase().includes(q) ||
        s.className.toLowerCase().includes(q) ||
        s.rollNumber.toLowerCase().includes(q) ||
        s.fatherName.toLowerCase().includes(q) ||
        s.phone.toLowerCase().includes(q)
      );
    });
  }, [activeBatch, rosterSearch, photoFilter]);

  if (teacherPreviewToken) {
    return (
      <TeacherPortal
        shareToken={teacherPreviewToken}
        previewBannerOnClose={() => {
          setTeacherPreviewToken(null);
          fetchBatches(true);
        }}
      />
    );
  }

  const openTicketsCount = supportTickets.filter((t) => t.status !== 'resolved').length;
  const showBatchesSidebar =
    workspaceView === 'studio' || workspaceView === 'students' || workspaceView === 'import';

  const navTabs: { id: StudioTab; label: string }[] = [
    { id: 'customers', label: 'Customers' },
    { id: 'import', label: 'Import & Data' },
    { id: 'students', label: `Students (${activeBatch?.students.length || 0})` },
    { id: 'studio', label: 'Card Studio' },
    { id: 'plans', label: 'Plans' },
    { id: 'support', label: openTicketsCount > 0 ? `Support (${openTicketsCount})` : 'Support' },
  ];

  return (
    <div className="min-h-screen h-screen bg-[#F8FAFC] text-[#0F172A] flex flex-col overflow-hidden">
      {/* 3-Zone Daylight Slate & Royal Cobalt Top Bar */}
      <header className="no-print h-14 bg-white border-b border-slate-200 px-5 flex items-center justify-between gap-4 shrink-0">
        {/* Zone 1: Brand Wordmark */}
        <div className="flex items-center gap-2.5 min-w-0 shrink-0">
          <span className="text-lg font-bold tracking-tight text-slate-900 font-display whitespace-nowrap">
            CardCraft <span className="text-blue-700">Studio</span>
          </span>
          <span className="hidden xl:inline text-xs text-slate-400">·</span>
          <span className="hidden xl:inline text-xs font-medium text-slate-600 truncate max-w-[140px]">
            {user.fullName}
          </span>
        </div>

        {/* Zone 2: Primary Navigation Tabs */}
        <nav className="hidden lg:flex items-center gap-6 text-sm font-medium">
          {navTabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setWorkspaceView(tab.id)}
              className={`py-4 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                workspaceView === tab.id
                  ? 'border-slate-900 text-slate-900 font-semibold'
                  : 'border-transparent text-slate-500 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </nav>

        {/* Zone 3: Studio Actions & Logout */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setWorkspaceView('plans')}
            title="View subscription & trial countdown"
            className={`hidden md:inline-flex h-8 px-2.5 rounded-lg border text-[11px] font-semibold font-mono tabular-nums items-center gap-1.5 whitespace-nowrap transition-colors ${
              accessState.isExpired
                ? 'border-red-300 bg-red-50 text-red-700 hover:bg-red-100'
                : accessState.hasActivePaidPlan
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                  : 'border-blue-200 bg-blue-50 text-blue-800 hover:bg-blue-100'
            }`}
          >
            <Clock className="w-3 h-3" />
            {accessState.isExpired
              ? 'Trial Expired'
              : accessState.hasActivePaidPlan
                ? `${user.planId === 'yearly' ? 'Yearly' : 'Monthly'} · ${accessState.remainingLabel}`
                : `Trial · ${accessState.remainingLabel}`}
          </button>
          <button
            type="button"
            disabled={backupBusy}
            onClick={handleDownloadFullBackup}
            title="Download full JSON backup of all your workspace data"
            className="hidden sm:inline-flex h-9 px-3 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 hover:border-slate-300 text-xs font-medium text-slate-700 hover:text-slate-900 items-center gap-1.5 whitespace-nowrap transition-colors disabled:opacity-50"
          >
            <DatabaseBackup className="w-3.5 h-3.5 text-blue-700" />
            {backupBusy ? 'Backing up...' : 'Backup'}
          </button>
          <button
            type="button"
            onClick={() => {
              fetchBatches(true);
              fetchSupportTickets(true);
              fetchCustomers(true);
            }}
            title="Sync all records"
            className="hidden sm:inline-flex h-9 px-3 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 hover:border-slate-300 text-xs font-medium text-slate-600 hover:text-slate-900 items-center gap-1.5 whitespace-nowrap transition-colors"
          >
            <RefreshCw className="w-3.5 h-3.5 text-blue-700" />
            Sync
          </button>
          <button
            type="button"
            disabled={!activeBatch}
            onClick={() => {
              if (accessState.isExpired) {
                setTrialLockoutModalOpen(true);
              } else {
                setShareOpen(true);
              }
            }}
            className={`h-9 px-3.5 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 disabled:opacity-40 transition-colors ${
              accessState.isExpired
                ? 'border-slate-200 bg-slate-100 text-slate-500'
                : 'border-blue-200 bg-blue-50 hover:bg-blue-100 text-blue-700'
            }`}
          >
            {accessState.isExpired ? <Lock className="w-3.5 h-3.5" /> : <Share2 className="w-3.5 h-3.5" />}
            Share Teacher Form
          </button>
          <button
            type="button"
            disabled={!activeBatch}
            onClick={() => setPrintOpen(true)}
            className="h-9 px-3.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 disabled:opacity-40 transition-colors"
          >
            <Printer className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Export &amp; Print</span>
          </button>
          <button
            type="button"
            onClick={() => setLogoutPromptOpen(true)}
            title={`Sign out (${user.email})`}
            className="h-9 px-3 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 hover:text-slate-900 inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
          >
            <LogOut className="w-3.5 h-3.5 text-slate-500" />
            <span className="hidden sm:inline">Logout</span>
          </button>
        </div>
      </header>

      {/* Account 1-Day Trial / Expiry Banner */}
      {accessState.isExpired ? (
        <div className="no-print px-5 py-2.5 bg-red-50 border-b border-red-200 text-xs text-red-950 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
            <span>
              <strong>1-Day Trial Expired — Subscribe to Continue ($13/mo or $116/yr).</strong>{' '}
              Editing, adding records, and Teacher Intake links are paused. Support:{' '}
              <a href={`tel:${supportPhone}`} className="font-mono font-semibold underline">
                {supportPhone}
              </a>
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={backupBusy}
              onClick={handleDownloadFullBackup}
              className="h-7 px-3 rounded-md border border-red-300 bg-white hover:bg-red-100 text-[11px] font-semibold text-red-800 inline-flex items-center gap-1.5"
            >
              <FileDown className="w-3 h-3" />
              {backupBusy ? 'Saving...' : 'Download Full Backup (.json)'}
            </button>
            <button
              type="button"
              onClick={() => setWorkspaceView('plans')}
              className="h-7 px-3 rounded-md bg-red-700 hover:bg-red-800 text-white text-[11px] font-semibold inline-flex items-center gap-1.5"
            >
              <CreditCard className="w-3 h-3" />
              Subscribe ($13/mo or $116/yr)
            </button>
          </div>
        </div>
      ) : (
        !accessState.hasActivePaidPlan && (
          <div className="no-print px-5 py-2 bg-slate-50 border-b border-slate-200 text-xs text-slate-700 flex flex-wrap items-center justify-between gap-3 shrink-0">
            <div className="flex items-center gap-2 min-w-0">
              <Clock className="w-3.5 h-3.5 text-blue-700 shrink-0" />
              <span>
                <strong>1-Day Free Trial:</strong>{' '}
                <span className="font-mono tabular-nums font-semibold text-blue-700">
                  {accessState.remainingLabel}
                </span>{' '}
                (expires{' '}
                <span className="tabular-nums">
                  {new Date(accessState.trialEndsAt).toLocaleString()}
                </span>
                ). Subscribe anytime for $13/mo or $116/yr.
              </span>
            </div>
            <button
              type="button"
              onClick={() => setWorkspaceView('plans')}
              className="text-xs font-semibold text-blue-700 hover:underline shrink-0"
            >
              View Plans ($13/mo · $116/yr) &rarr;
            </button>
          </div>
        )
      )}

      {batchReminder && (
        <div className="no-print px-5 py-2.5 bg-blue-50 border-b border-blue-200 text-xs text-slate-800 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <DatabaseBackup className="w-4 h-4 text-blue-700 shrink-0" />
            <span>
              Batch <strong>{batchReminder.schoolName}</strong> added. Download a local JSON backup
              so your batch &amp; Teacher Portal links stay safe before closing or restarting the
              server.
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={backupBusy}
              onClick={handleDownloadFullBackup}
              className="h-7 px-3 rounded-md bg-blue-700 hover:bg-blue-800 text-white text-[11px] font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              <FileDown className="w-3 h-3" />
              {backupBusy ? 'Saving...' : 'Download Full Backup (.json)'}
            </button>
            <button
              type="button"
              onClick={() => setBatchReminder(null)}
              className="h-7 px-2.5 rounded-md border border-blue-200 bg-white hover:bg-blue-100 text-[11px] font-medium text-slate-600"
            >
              Later
            </button>
          </div>
        </div>
      )}

      {dataLoadError && (
        <div className="no-print px-5 py-2 bg-red-50 border-b border-red-200 text-xs text-red-800 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <AlertCircle className="w-3.5 h-3.5 text-red-600 shrink-0" />
            <span>
              {dataLoadError} Need recovery help? Call{' '}
              <a href={`tel:${supportPhone}`} className="font-mono font-semibold underline">
                {supportPhone}
              </a>
            </span>
          </div>
          <button
            type="button"
            onClick={() => {
              setDataLoadError('');
              fetchBatches(false);
              fetchCustomers(false);
              fetchSupportTickets(false);
            }}
            className="h-7 px-3 rounded bg-red-700 hover:bg-red-800 text-white text-[11px] font-semibold shrink-0"
          >
            Retry Loading
          </button>
        </div>
      )}

      {backupNotice && (
        <div className="no-print px-5 py-2 bg-emerald-50 border-b border-emerald-200 text-xs text-emerald-900 flex items-center justify-between gap-3 shrink-0">
          <span className="font-medium">{backupNotice}</span>
          <button
            type="button"
            onClick={() => setBackupNotice('')}
            className="text-emerald-700 hover:text-emerald-950 shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {platformNotice && !noticeDismissed && (
        <div className="no-print px-5 py-2 bg-blue-50 border-b border-blue-200 text-xs text-blue-900 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <Info className="w-3.5 h-3.5 text-blue-700 shrink-0" />
            <span className="truncate">{platformNotice}</span>
          </div>
          <button
            type="button"
            onClick={() => setNoticeDismissed(true)}
            className="text-blue-700 hover:text-blue-950 shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Mobile / Tablet Navigation & Batch Strip */}
      <div className="no-print lg:hidden bg-white border-b border-slate-200 px-3 py-2 flex flex-wrap items-center justify-between gap-2 shrink-0">
        {showBatchesSidebar && (
          <select
            aria-label="Select school batch"
            value={activeBatch?.id || ''}
            onChange={(e) => setActiveBatchId(e.target.value)}
            className="h-8 px-2 rounded border border-slate-200 bg-white text-xs font-medium text-slate-900 max-w-[165px]"
          >
            {batches.map((b) => (
              <option key={b.id} value={b.id}>
                {b.schoolName} ({b.students.length})
              </option>
            ))}
          </select>
        )}
        <div className="flex items-center gap-1 p-0.5 bg-slate-100 border border-slate-200 rounded-lg overflow-x-auto">
          {navTabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setWorkspaceView(tab.id)}
              className={`px-2.5 py-1 rounded text-xs font-medium whitespace-nowrap ${
                workspaceView === tab.id ? 'bg-slate-900 text-white' : 'text-slate-600'
              }`}
            >
              {tab.id === 'import' ? 'Import' : tab.id === 'studio' ? 'Studio' : tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Main Studio Body */}
      <div className="no-print flex-1 flex min-h-0 overflow-hidden">
        {/* Left Sidebar: School Batches & Preview Switcher */}
        {showBatchesSidebar && (
        <aside className="w-64 bg-white border-r border-slate-200 flex-col shrink-0 hidden md:flex">
          <div className="p-3.5 border-b border-slate-200 flex items-center justify-between">
            <div className="min-w-0">
              <div className="text-xs font-semibold text-slate-900 truncate">{studioName}</div>
              <div className="text-[11px] text-slate-500">
                {saveState === 'saving'
                  ? 'Saving changes...'
                  : saveState === 'error'
                    ? 'Save retry needed'
                    : 'All designs saved'}
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                if (accessState.isExpired) {
                  setTrialLockoutModalOpen(true);
                } else {
                  setCreatingBatch((v) => !v);
                }
              }}
              title={accessState.isExpired ? 'Trial expired — subscribe to create batches' : 'Create new school batch'}
              className="w-7 h-7 rounded-md bg-slate-900 text-white hover:bg-slate-800 flex items-center justify-center shrink-0 transition-colors"
            >
              {accessState.isExpired ? <Lock className="w-3.5 h-3.5" /> : <Plus className="w-4 h-4" />}
            </button>
          </div>

          {creatingBatch && (
            <form
              onSubmit={handleCreateBatch}
              className="p-3 border-b border-slate-200 bg-slate-50 space-y-2"
            >
              {batchCreateError && (
                <div className="p-2 rounded bg-red-50 border border-red-200 text-[11px] text-red-700 space-y-1">
                  <div>{batchCreateError}</div>
                  <button
                    type="button"
                    onClick={() => {
                      setCreatingBatch(false);
                      setBatchCreateError('');
                      setWorkspaceView('plans');
                    }}
                    className="font-semibold text-blue-700 hover:underline"
                  >
                    View Monthly / Yearly Plans &rarr;
                  </button>
                </div>
              )}
              <input
                type="text"
                required
                placeholder="School / Client Name"
                value={newSchoolName}
                onChange={(e) => setNewSchoolName(e.target.value)}
                className="w-full h-8 px-2.5 rounded border border-slate-200 bg-white text-xs text-slate-900 focus:outline-none focus:border-blue-600"
              />
              <input
                type="text"
                placeholder="Batch (e.g. Grade 1-12)"
                value={newBatchName}
                onChange={(e) => setNewBatchName(e.target.value)}
                className="w-full h-8 px-2.5 rounded border border-slate-200 bg-white text-xs text-slate-900 focus:outline-none focus:border-blue-600"
              />
              <input
                type="text"
                placeholder="Session (e.g. 2026–2027)"
                value={newAcademicYear}
                onChange={(e) => setNewAcademicYear(e.target.value)}
                className="w-full h-8 px-2.5 rounded border border-slate-200 bg-white text-xs text-slate-900 focus:outline-none focus:border-blue-600"
              />
              <div className="flex items-center gap-1.5">
                <button
                  type="submit"
                  className="flex-1 h-7 rounded bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800"
                >
                  Create Batch
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setCreatingBatch(false);
                    setBatchCreateError('');
                  }}
                  className="h-7 px-2 rounded border border-slate-200 bg-white text-xs text-slate-600 hover:bg-slate-100"
                >
                  Cancel
                </button>
              </div>
            </form>
          )}

          {/* Batches List */}
          <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
            {loading ? (
              <div className="p-4 space-y-3">
                <div className="h-12 bg-slate-100 rounded animate-pulse" />
                <div className="h-12 bg-slate-100 rounded animate-pulse" />
              </div>
            ) : batches.length === 0 ? (
              <div className="p-5 text-xs text-slate-500 text-center">
                No school batches yet. Click + above to create one.
              </div>
            ) : (
              batches.map((b) => {
                const isSelected = b.id === activeBatch?.id;
                return (
                  <div
                    key={b.id}
                    onClick={() => setActiveBatchId(b.id)}
                    className={`px-3.5 py-3 cursor-pointer transition-colors group ${
                      isSelected ? 'bg-blue-50/75 text-blue-950' : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div
                          className={`text-xs font-semibold truncate ${
                            isSelected ? 'text-blue-700' : 'text-slate-900'
                          }`}
                        >
                          {b.schoolName}
                        </div>
                        <div className="text-[11px] text-slate-500 truncate mt-0.5">
                          {b.batchName}
                        </div>
                        <div className="text-[11px] text-slate-500 mt-1 font-mono tabular-nums">
                          {b.students.length} {b.students.length === 1 ? 'student' : 'students'} ·{' '}
                          {b.formPaused ? 'Paused' : 'Open'}
                        </div>
                      </div>
                      {batches.length > 1 && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDeleteBatch(b.id);
                          }}
                          title="Delete batch"
                          className="opacity-0 group-hover:opacity-100 text-slate-400 hover:text-red-600 p-1"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Quick Student Preview Switcher */}
          {activeBatch && activeBatch.students.length > 0 && (
            <div className="border-t border-slate-200 p-3 bg-slate-50/80 max-h-52 flex flex-col">
              <div className="flex items-center justify-between mb-2">
                <span className="text-[11px] font-semibold text-slate-500">Preview Record</span>
                <span className="text-[11px] font-mono tabular-nums text-blue-700">
                  {activeStudentIndex + 1}/{activeBatch.students.length}
                </span>
              </div>
              <div className="overflow-y-auto space-y-1">
                {activeBatch.students.map((st) => (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => {
                      setActiveStudentId(st.id);
                      setWorkspaceView('studio');
                    }}
                    className={`w-full px-2 py-1.5 rounded text-left text-xs flex items-center justify-between gap-2 ${
                      activeStudent.id === st.id
                        ? 'bg-white border border-blue-300 font-semibold text-slate-900 shadow-2xs'
                        : 'text-slate-600 hover:bg-white hover:text-slate-900'
                    }`}
                  >
                    <span className="truncate">{st.fullName}</span>
                    <span className="text-[10px] font-mono text-blue-700 shrink-0">
                      {st.rollNumber}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </aside>
        )}

        {/* Center Main Content */}
        {workspaceView === 'customers' ? (
          <CustomersWorkspace
            customers={customers}
            loading={customersLoading}
            onCreate={handleCreateCustomer}
            onUpdate={handleUpdateCustomer}
            onDelete={handleDeleteCustomer}
            trialExpired={accessState.isExpired}
            onOpenPlans={() => setWorkspaceView('plans')}
          />
        ) : workspaceView === 'plans' ? (
          <SubscriptionPlansWorkspace
            token={token}
            user={user}
            supportPhone={supportPhone}
            onUserUpdated={onUserUpdated}
            onSessionExpired={onSessionExpired}
            onDownloadFullBackup={handleDownloadFullBackup}
            backupBusy={backupBusy}
          />
        ) : workspaceView === 'support' ? (
          <SupportDeskWorkspace
            tickets={supportTickets}
            loading={ticketsLoading}
            onUpdateTicket={handleUpdateSupportTicket}
            onDeleteTicket={handleDeleteSupportTicket}
            onOpenNewTicketModal={() => setSupportModalOpen(true)}
          />
        ) : !activeBatch ? (
          <main className="flex-1 flex items-center justify-center p-8 text-sm text-slate-500 bg-[#F8FAFC]">
            Create or select a school batch in the left sidebar to start designing ID cards.
          </main>
        ) : workspaceView === 'import' ? (
          /* 2. IMPORT & DATA VIEW */
          <ImportWorkspace
            batch={activeBatch}
            allBatches={batches}
            customers={customers}
            lastBackupAt={user.lastBackupAt}
            supportPhone={supportPhone}
            authHeaders={authHeaders}
            onBatchUpdated={(updated) => {
              setBatches((prev) => prev.map((b) => (b.id === updated.id ? updated : b)));
              setHasUnbackedChanges(true);
            }}
            onBackupRestored={handleBackupRestored}
            onDownloadFullBackup={handleDownloadFullBackup}
            backupBusy={backupBusy}
            onSessionExpired={onSessionExpired}
            onExportCsv={handleExportCsv}
            onExportCustomersCsv={handleExportCustomersCsv}
            trialExpired={accessState.isExpired}
            onOpenPlans={() => setWorkspaceView('plans')}
          />
        ) : workspaceView === 'students' ? (
          /* 3. STUDENTS ROSTER VIEW */
          <main className="flex-1 overflow-y-auto p-6 bg-[#F8FAFC]">
            <div className="max-w-5xl mx-auto space-y-4">
              <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h1 className="text-lg font-bold text-slate-900 font-display">
                    {activeBatch.schoolName} — Student Roster
                  </h1>
                  <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                    {activeBatch.batchName} · Session {activeBatch.academicYear} ·{' '}
                    <span className="text-blue-700 font-mono font-semibold">
                      {activeBatch.students.length} Records
                    </span>
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={accessState.isExpired}
                    onClick={() => setAddingStudent((v) => !v)}
                    className="h-9 px-3.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 disabled:opacity-45"
                  >
                    {accessState.isExpired ? (
                      <Lock className="w-3.5 h-3.5 text-slate-500" />
                    ) : (
                      <UserPlus className="w-3.5 h-3.5 text-blue-700" />
                    )}
                    {accessState.isExpired ? 'Add Locked' : 'Add Student'}
                  </button>
                  <button
                    type="button"
                    onClick={handleExportCsv}
                    disabled={activeBatch.students.length === 0}
                    className="h-9 px-3.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 disabled:opacity-40"
                  >
                    <FileDown className="w-3.5 h-3.5 text-blue-700" />
                    Export Students (CSV)
                  </button>
                  <button
                    type="button"
                    onClick={handleExportCustomersCsv}
                    disabled={customers.length === 0}
                    className="h-9 px-3.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 disabled:opacity-40"
                  >
                    <FileDown className="w-3.5 h-3.5 text-blue-700" />
                    Export Customers (CSV)
                  </button>
                  <button
                    type="button"
                    onClick={() => setPrintOpen(true)}
                    disabled={activeBatch.students.length === 0}
                    className="h-9 px-4 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-40"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    Generate All IDs
                  </button>
                </div>
              </div>

              {addingStudent && (
                <form
                  onSubmit={handleAddStudentDirectly}
                  className="bg-white border border-blue-200 rounded-2xl p-5 shadow-xs grid grid-cols-1 sm:grid-cols-3 gap-3"
                >
                  <input
                    type="text"
                    required
                    placeholder="Student Full Name *"
                    value={newStudentForm.fullName}
                    onChange={(e) =>
                      setNewStudentForm((p) => ({ ...p, fullName: e.target.value }))
                    }
                    className="h-9 px-3 rounded-lg border border-slate-200 bg-white text-xs text-slate-900 focus:outline-none focus:border-blue-600"
                  />
                  <input
                    type="text"
                    required
                    placeholder="Class / Grade *"
                    value={newStudentForm.className}
                    onChange={(e) =>
                      setNewStudentForm((p) => ({ ...p, className: e.target.value }))
                    }
                    className="h-9 px-3 rounded-lg border border-slate-200 bg-white text-xs text-slate-900 focus:outline-none focus:border-blue-600"
                  />
                  <input
                    type="text"
                    required
                    placeholder="ID / Roll No *"
                    value={newStudentForm.rollNumber}
                    onChange={(e) =>
                      setNewStudentForm((p) => ({ ...p, rollNumber: e.target.value }))
                    }
                    className="h-9 px-3 rounded-lg border border-slate-200 bg-white text-xs font-mono text-slate-900 focus:outline-none focus:border-blue-600"
                  />
                  <input
                    type="text"
                    placeholder="Father's Name"
                    value={newStudentForm.fatherName}
                    onChange={(e) =>
                      setNewStudentForm((p) => ({ ...p, fatherName: e.target.value }))
                    }
                    className="h-9 px-3 rounded-lg border border-slate-200 bg-white text-xs text-slate-900 focus:outline-none focus:border-blue-600"
                  />
                  <input
                    type="text"
                    placeholder="Mother's Name"
                    value={newStudentForm.motherName}
                    onChange={(e) =>
                      setNewStudentForm((p) => ({ ...p, motherName: e.target.value }))
                    }
                    className="h-9 px-3 rounded-lg border border-slate-200 bg-white text-xs text-slate-900 focus:outline-none focus:border-blue-600"
                  />
                  <input
                    type="date"
                    value={newStudentForm.dob}
                    onChange={(e) => setNewStudentForm((p) => ({ ...p, dob: e.target.value }))}
                    className="h-9 px-3 rounded-lg border border-slate-200 bg-white text-xs text-slate-900 focus:outline-none focus:border-blue-600"
                  />
                  <input
                    type="text"
                    placeholder="Blood Group"
                    value={newStudentForm.bloodGroup}
                    onChange={(e) =>
                      setNewStudentForm((p) => ({ ...p, bloodGroup: e.target.value }))
                    }
                    className="h-9 px-3 rounded-lg border border-slate-200 bg-white text-xs text-slate-900 focus:outline-none focus:border-blue-600"
                  />
                  <input
                    type="tel"
                    placeholder="Guardian Phone"
                    value={newStudentForm.phone}
                    onChange={(e) => setNewStudentForm((p) => ({ ...p, phone: e.target.value }))}
                    className="h-9 px-3 rounded-lg border border-slate-200 bg-white text-xs text-slate-900 focus:outline-none focus:border-blue-600"
                  />
                  <input
                    type="text"
                    placeholder="Address"
                    value={newStudentForm.address}
                    onChange={(e) => setNewStudentForm((p) => ({ ...p, address: e.target.value }))}
                    className="h-9 px-3 rounded-lg border border-slate-200 bg-white text-xs text-slate-900 focus:outline-none focus:border-blue-600"
                  />
                  <div className="sm:col-span-3 flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setAddingStudent(false)}
                      className="h-8 px-3 rounded-lg border border-slate-200 text-xs font-medium text-slate-600 hover:bg-slate-50"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      className="h-8 px-4 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold"
                    >
                      Save Student
                    </button>
                  </div>
                </form>
              )}

              {/* Search & Filter Strip */}
              <div className="bg-white border border-slate-200 rounded-2xl shadow-xs overflow-hidden">
                <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
                  <div className="relative w-full sm:w-72">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      placeholder="Filter by name, class, ID, father, phone..."
                      value={rosterSearch}
                      onChange={(e) => setRosterSearch(e.target.value)}
                      className="w-full h-9 pl-8 pr-3 rounded-lg border border-slate-200 bg-white text-xs text-slate-900 focus:outline-none focus:border-blue-600"
                    />
                  </div>
                  <div className="flex items-center gap-1 p-1 bg-slate-100 border border-slate-200 rounded-lg">
                    {(
                      [
                        { id: 'all', label: 'All' },
                        { id: 'with_photo', label: 'Has Photo' },
                        { id: 'missing_photo', label: 'Needs Photo' },
                      ] as const
                    ).map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setPhotoFilter(f.id)}
                        className={`px-3 py-1 rounded-md text-xs font-medium transition-colors ${
                          photoFilter === f.id
                            ? 'bg-slate-900 text-white'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>
                </div>

                {filteredRoster.length === 0 ? (
                  <div className="p-12 text-center text-xs text-slate-500">
                    No matching student entries. Share the Teacher Intake Link or import an Excel
                    sheet to populate this batch.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-500">
                          <th className="py-2.5 px-4">Student</th>
                          <th className="py-2.5 px-4">Class / Grade</th>
                          <th className="py-2.5 px-4">ID / Roll No</th>
                          <th className="py-2.5 px-4">Father</th>
                          <th className="py-2.5 px-4">Phone</th>
                          <th className="py-2.5 px-4 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 text-xs">
                        {filteredRoster.map((st) => (
                          <tr key={st.id} className="hover:bg-slate-50/80">
                            <td className="py-2.5 px-4">
                              <div className="flex items-center gap-2.5">
                                <div className="w-7 h-8 rounded bg-slate-100 border border-slate-200 overflow-hidden flex items-center justify-center shrink-0">
                                  {st.photoUrl ? (
                                    <img
                                      src={st.photoUrl}
                                      alt={st.fullName}
                                      referrerPolicy="no-referrer"
                                      className="w-full h-full object-cover"
                                    />
                                  ) : (
                                    <span className="text-[10px] font-semibold text-slate-400">
                                      —
                                    </span>
                                  )}
                                </div>
                                <span className="font-semibold text-slate-900">{st.fullName}</span>
                              </div>
                            </td>
                            <td className="py-2.5 px-4 text-slate-600">{st.className}</td>
                            <td className="py-2.5 px-4 font-mono tabular-nums text-blue-700">
                              {st.rollNumber}
                            </td>
                            <td className="py-2.5 px-4 text-slate-600">{st.fatherName || '—'}</td>
                            <td className="py-2.5 px-4 font-mono tabular-nums text-slate-600">
                              {st.phone || '—'}
                            </td>
                            <td className="py-2.5 px-4 text-right whitespace-nowrap space-x-1.5">
                              <button
                                type="button"
                                onClick={() => {
                                  setActiveStudentId(st.id);
                                  setWorkspaceView('studio');
                                }}
                                className="px-2.5 py-1 rounded border border-slate-200 bg-white hover:bg-slate-50 text-slate-800 font-medium"
                              >
                                Preview Card
                              </button>
                              <button
                                type="button"
                                disabled={accessState.isExpired}
                                onClick={() => setEditingStudent({ ...st })}
                                className="p-1.5 rounded border border-slate-200 text-slate-500 hover:text-slate-900 hover:bg-slate-50 disabled:opacity-40"
                                title={accessState.isExpired ? 'Trial expired — subscribe to edit' : 'Edit / Fix Student'}
                              >
                                <Pencil className="w-3.5 h-3.5 inline" />
                              </button>
                              <button
                                type="button"
                                disabled={accessState.isExpired}
                                onClick={() => handleDeleteStudent(st.id)}
                                className="p-1.5 rounded border border-slate-200 text-slate-500 hover:text-red-600 hover:bg-red-50 disabled:opacity-40"
                                title={accessState.isExpired ? 'Trial expired — subscribe to delete' : 'Delete student'}
                              >
                                <Trash2 className="w-3.5 h-3.5 inline" />
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          </main>
        ) : (
          /* 4. CARD STUDIO VIEW */
          <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
            {/* Excel/Word-Style Top Formatting Ribbon */}
            <FormattingRibbon
              template={activeBatch.template}
              selectedElement={selectedElement}
              onSelectElement={setSelectedElement}
              onUpdateElement={handleUpdateElement}
              onToggleHeader={() =>
                updateTemplate((prev) => ({
                  ...prev,
                  header: { ...prev.header, visible: !prev.header.visible },
                }))
              }
              onToggleFooter={() =>
                updateTemplate((prev) => ({
                  ...prev,
                  footer: { ...prev.footer, visible: !prev.footer.visible },
                }))
              }
              onToggleCopyright={() =>
                updateTemplate((prev) => ({
                  ...prev,
                  copyright: { ...prev.copyright, enabled: !prev.copyright.enabled },
                }))
              }
              onAlignMedia={handleAlignMedia}
              onJumpToInspectorTab={setInspectorTab}
              onUndo={handleUndo}
              canUndo={undoStack.length > 0}
            />

            {/* Card Viewport */}
            <div className="flex-1 overflow-auto flex flex-col items-center justify-center p-6 sm:p-10 bg-[#ECEFF3]">
              <div className="mb-4 flex flex-wrap items-center justify-center gap-3 text-xs text-slate-500">
                <span>
                  Click any text, logo, or portrait on the card to format or remove it above
                </span>
                <span aria-hidden="true">·</span>
                <button
                  type="button"
                  onClick={() =>
                    updateTemplate(() => createDefaultTemplate(activeBatch.schoolName))
                  }
                  className="text-blue-700 font-medium underline hover:text-blue-800"
                >
                  Reset Template
                </button>
              </div>

              <IdCardPreview
                template={activeBatch.template}
                student={activeStudent}
                selectedElement={selectedElement}
                onSelectElement={setSelectedElement}
                onHideElement={(id) => handleUpdateElement(id, { visible: false })}
                interactive={true}
                scale={cardScale}
              />

              {/* Bottom Canvas Bar: Student Switcher, Zoom, Single PNG Export */}
              <div className="mt-6 flex flex-wrap items-center justify-center gap-3 bg-white border border-slate-200 rounded-xl px-4 py-2 shadow-lg">
                {activeBatch.students.length > 1 && (
                  <div className="flex items-center gap-1 pr-2 border-r border-slate-200">
                    <button
                      type="button"
                      onClick={() => {
                        const prevIdx =
                          (activeStudentIndex - 1 + activeBatch.students.length) %
                          activeBatch.students.length;
                        setActiveStudentId(activeBatch.students[prevIdx].id);
                      }}
                      className="w-7 h-7 rounded hover:bg-slate-100 flex items-center justify-center text-slate-500 hover:text-slate-900"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>
                    <span className="text-xs font-medium text-slate-900 max-w-[140px] truncate px-1">
                      {activeStudent.fullName}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        const nextIdx = (activeStudentIndex + 1) % activeBatch.students.length;
                        setActiveStudentId(activeBatch.students[nextIdx].id);
                      }}
                      className="w-7 h-7 rounded hover:bg-slate-100 flex items-center justify-center text-slate-500 hover:text-slate-900"
                    >
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                )}

                <div className="flex items-center gap-1 pr-2 border-r border-slate-200">
                  {[0.85, 1, 1.15].map((z) => (
                    <button
                      key={z}
                      type="button"
                      onClick={() => setCardScale(z)}
                      className={`px-2 py-1 rounded text-xs font-mono tabular-nums ${
                        cardScale === z
                          ? 'bg-slate-900 text-white font-semibold'
                          : 'text-slate-600 hover:bg-slate-100'
                      }`}
                    >
                      {Math.round(z * 100)}%
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  disabled={downloadingSingle}
                  onClick={handleDownloadSinglePng}
                  className="h-8 px-3.5 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50 transition-colors"
                >
                  <Download className="w-3.5 h-3.5" />
                  {downloadingSingle ? 'Rendering 300 DPI...' : 'Download 300-DPI PNG'}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Right Design Inspector (visible in Card Studio view) */}
        {activeBatch && workspaceView === 'studio' && (
          <DesignInspector
            batch={activeBatch}
            activeTab={inspectorTab}
            onChangeTab={setInspectorTab}
            onUpdateTemplate={updateTemplate}
            onUpdateBatchMeta={handleUpdateBatchMeta}
          />
        )}
      </div>

      {/* Platform Copyright & Support Footer Bar */}
      <footer className="no-print h-7 bg-white border-t border-slate-200 px-5 flex items-center justify-between text-[11px] text-slate-500 shrink-0">
        <span className="truncate">
          &copy; {new Date().getFullYear()} {studioName} · CardCraft Studio · Account{' '}
          <span className="font-mono">{user.id}</span>
        </span>
        <div className="flex items-center gap-3 shrink-0">
          <span>
            Support:{' '}
            <a
              href={`tel:${supportPhone}`}
              className="font-mono font-semibold text-slate-700 hover:text-blue-700"
            >
              {supportPhone}
            </a>
          </span>
          <span aria-hidden="true" className="hidden sm:inline text-slate-300">
            ·
          </span>
          <button
            type="button"
            onClick={() => setSupportModalOpen(true)}
            className="text-blue-700 hover:underline font-medium"
          >
            Helpdesk
          </button>
        </div>
      </footer>

      {/* Edit / Fix Student Modal */}
      {editingStudent && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveStudentEdit}
            className="bg-white border border-slate-200 rounded-2xl w-full max-w-lg shadow-2xl overflow-hidden"
          >
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-base font-semibold text-slate-900 font-display">
                Edit Student Record
              </h2>
              <button
                type="button"
                onClick={() => setEditingStudent(null)}
                className="w-8 h-8 rounded-lg text-slate-400 hover:text-slate-700 flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-6 space-y-3 max-h-[75vh] overflow-y-auto">
              <div className="flex items-center gap-3 pb-2 border-b border-slate-200">
                <div className="w-12 h-14 rounded-lg bg-slate-100 border border-slate-200 overflow-hidden flex items-center justify-center shrink-0">
                  {editingStudent.photoUrl ? (
                    <img
                      src={editingStudent.photoUrl}
                      alt={editingStudent.fullName}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <span className="text-[10px] text-slate-400">No Photo</span>
                  )}
                </div>
                <label className="cursor-pointer h-8 px-3 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 inline-flex items-center gap-1.5">
                  <Upload className="w-3.5 h-3.5 text-blue-700" />
                  Replace Portrait
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      e.target.value = '';
                      if (!file) return;
                      const url = await compressImageFile(file, 540, 'image/jpeg', 0.85);
                      setEditingStudent((prev) => (prev ? { ...prev, photoUrl: url } : prev));
                    }}
                    className="hidden"
                  />
                </label>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  type="text"
                  required
                  placeholder="Full Name"
                  value={editingStudent.fullName}
                  onChange={(e) =>
                    setEditingStudent((p) => (p ? { ...p, fullName: e.target.value } : p))
                  }
                  className="sm:col-span-2 h-9 px-3 rounded-lg border border-slate-200 bg-white text-xs text-slate-900 focus:outline-none focus:border-blue-600"
                />
                <input
                  type="text"
                  required
                  placeholder="Class"
                  value={editingStudent.className}
                  onChange={(e) =>
                    setEditingStudent((p) => (p ? { ...p, className: e.target.value } : p))
                  }
                  className="h-9 px-3 rounded-lg border border-slate-200 bg-white text-xs text-slate-900 focus:outline-none focus:border-blue-600"
                />
                <input
                  type="text"
                  required
                  placeholder="Roll Number"
                  value={editingStudent.rollNumber}
                  onChange={(e) =>
                    setEditingStudent((p) => (p ? { ...p, rollNumber: e.target.value } : p))
                  }
                  className="h-9 px-3 rounded-lg border border-slate-200 bg-white text-xs font-mono text-slate-900 focus:outline-none focus:border-blue-600"
                />
                <input
                  type="text"
                  placeholder="Father's Name"
                  value={editingStudent.fatherName}
                  onChange={(e) =>
                    setEditingStudent((p) => (p ? { ...p, fatherName: e.target.value } : p))
                  }
                  className="h-9 px-3 rounded-lg border border-slate-200 bg-white text-xs text-slate-900 focus:outline-none focus:border-blue-600"
                />
                <input
                  type="text"
                  placeholder="Mother's Name"
                  value={editingStudent.motherName}
                  onChange={(e) =>
                    setEditingStudent((p) => (p ? { ...p, motherName: e.target.value } : p))
                  }
                  className="h-9 px-3 rounded-lg border border-slate-200 bg-white text-xs text-slate-900 focus:outline-none focus:border-blue-600"
                />
                <input
                  type="date"
                  value={editingStudent.dob}
                  onChange={(e) =>
                    setEditingStudent((p) => (p ? { ...p, dob: e.target.value } : p))
                  }
                  className="h-9 px-3 rounded-lg border border-slate-200 bg-white text-xs text-slate-900 focus:outline-none focus:border-blue-600"
                />
                <input
                  type="text"
                  placeholder="Blood Group"
                  value={editingStudent.bloodGroup}
                  onChange={(e) =>
                    setEditingStudent((p) => (p ? { ...p, bloodGroup: e.target.value } : p))
                  }
                  className="h-9 px-3 rounded-lg border border-slate-200 bg-white text-xs text-slate-900 focus:outline-none focus:border-blue-600"
                />
                <input
                  type="tel"
                  placeholder="Phone"
                  value={editingStudent.phone}
                  onChange={(e) =>
                    setEditingStudent((p) => (p ? { ...p, phone: e.target.value } : p))
                  }
                  className="sm:col-span-2 h-9 px-3 rounded-lg border border-slate-200 bg-white text-xs text-slate-900 focus:outline-none focus:border-blue-600"
                />
                <input
                  type="text"
                  placeholder="Address"
                  value={editingStudent.address}
                  onChange={(e) =>
                    setEditingStudent((p) => (p ? { ...p, address: e.target.value } : p))
                  }
                  className="sm:col-span-2 h-9 px-3 rounded-lg border border-slate-200 bg-white text-xs text-slate-900 focus:outline-none focus:border-blue-600"
                />
              </div>
            </div>
            <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingStudent(null)}
                className="h-9 px-4 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-600 hover:bg-slate-100"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingStudentEdit}
                className="h-9 px-4 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold disabled:opacity-50"
              >
                {savingStudentEdit ? 'Saving...' : 'Save Changes'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Share Teacher Form Modal */}
      {shareOpen && activeBatch && (
        <ShareModal
          batch={activeBatch}
          onClose={() => setShareOpen(false)}
          onTogglePause={handleTogglePause}
          onRegenerateToken={handleRegenerateToken}
          onOpenTeacherPreview={() => {
            setShareOpen(false);
            setTeacherPreviewToken(activeBatch.shareToken);
          }}
        />
      )}

      {/* Print / Batch Export Modal */}
      {printOpen && activeBatch && (
        <PrintSheetModal batch={activeBatch} onClose={() => setPrintOpen(false)} />
      )}

      {/* Customer Support Modal */}
      {supportModalOpen && (
        <SupportModal
          source="studio"
          schoolName={activeBatch?.schoolName || studioName}
          studioName={user.businessName || studioName}
          defaultName={user.fullName}
          defaultEmail={user.email}
          authToken={token}
          supportPhone={supportPhone}
          onClose={() => setSupportModalOpen(false)}
          onTicketCreated={() => fetchSupportTickets(true)}
        />
      )}

      {/* Logout Auto-Save Backup Prompt Modal */}
      {logoutPromptOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-md shadow-2xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-blue-50 border border-blue-200 flex items-center justify-center shrink-0">
                  <DatabaseBackup className="w-4 h-4 text-blue-700" />
                </div>
                <h2 className="text-base font-semibold text-slate-900 font-display">
                  Save Backup Before Logout?
                </h2>
              </div>
              <button
                type="button"
                disabled={logoutBusy}
                onClick={() => setLogoutPromptOpen(false)}
                className="w-8 h-8 rounded-lg text-slate-400 hover:text-slate-700 flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-4">
              <p className="text-xs text-slate-600 leading-relaxed">
                {hasUnbackedChanges
                  ? 'You made changes in this session that have not been saved to a local backup file yet. Download a copy so your data stays safe if the server sleeps or restarts.'
                  : 'Download a local backup copy of your batches, students, photos, and customers before signing out.'}
              </p>

              <div className="grid grid-cols-3 gap-2.5 text-center">
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-2.5">
                  <div className="text-[11px] text-slate-500">Batches</div>
                  <div className="text-sm font-bold text-slate-900 tabular-nums mt-0.5">
                    {batches.length}
                  </div>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-2.5">
                  <div className="text-[11px] text-slate-500">Students</div>
                  <div className="text-sm font-bold text-blue-700 tabular-nums mt-0.5">
                    {batches.reduce((sum, b) => sum + b.students.length, 0)}
                  </div>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-2.5">
                  <div className="text-[11px] text-slate-500">Customers</div>
                  <div className="text-sm font-bold text-slate-900 tabular-nums mt-0.5">
                    {customers.length}
                  </div>
                </div>
              </div>

              <div className="space-y-2 pt-1">
                <button
                  type="button"
                  disabled={logoutBusy || backupBusy}
                  onClick={handleBackupAndLogout}
                  className="w-full h-10 px-4 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold inline-flex items-center justify-center gap-2 disabled:opacity-50 transition-colors"
                >
                  <FileDown className="w-4 h-4" />
                  {logoutBusy ? 'Downloading Backup...' : 'Download Backup (.json) & Logout'}
                </button>

                {activeBatch && activeBatch.students.length > 0 && (
                  <button
                    type="button"
                    disabled={logoutBusy}
                    onClick={() => {
                      handleExportCsv();
                      setLogoutPromptOpen(false);
                      onLogout();
                    }}
                    className="w-full h-9 px-4 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center justify-center gap-1.5"
                  >
                    <FileDown className="w-3.5 h-3.5 text-blue-700" />
                    Export Students (CSV) &amp; Logout
                  </button>
                )}

                <div className="grid grid-cols-2 gap-2 pt-1">
                  <button
                    type="button"
                    disabled={logoutBusy}
                    onClick={() => setLogoutPromptOpen(false)}
                    className="h-9 px-3 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={logoutBusy}
                    onClick={() => {
                      setLogoutPromptOpen(false);
                      onLogout();
                    }}
                    className="h-9 px-3 rounded-lg border border-slate-200 bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-800"
                  >
                    Logout Without Saving
                  </button>
                </div>
              </div>
            </div>

            <div className="px-6 py-3 border-t border-slate-200 bg-slate-50 text-[11px] text-slate-500 flex items-center justify-between">
              <span>
                Last backup:{' '}
                <strong className="text-slate-700 tabular-nums">
                  {user.lastBackupAt
                    ? new Date(user.lastBackupAt).toLocaleString()
                    : 'Not backed up yet'}
                </strong>
              </span>
              <a
                href={`tel:${supportPhone}`}
                className="font-mono font-semibold text-blue-700 hover:underline"
              >
                {supportPhone}
              </a>
            </div>
          </div>
        </div>
      )}

      {/* 1-Day Trial Expired Lockout Modal (Backup & CSV Exports Remain Unlocked) */}
      {trialLockoutModalOpen && accessState.isExpired && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-md shadow-2xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-lg bg-red-50 border border-red-200 flex items-center justify-center shrink-0">
                  <Lock className="w-4 h-4 text-red-600" />
                </div>
                <div>
                  <h2 className="text-sm font-bold text-slate-900 font-display">
                    1-Day Trial Expired — Subscribe to Continue
                  </h2>
                  <p className="text-[11px] text-slate-500 font-mono">
                    $13/mo or $116/yr · Full Backup Always Unlocked
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setTrialLockoutModalOpen(false)}
                className="w-8 h-8 rounded-lg text-slate-400 hover:text-slate-700 flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-4">
              <p className="text-xs text-slate-600 leading-relaxed">
                Your 24-hour free trial has ended. Creating or editing batches, customers, and
                students, or sharing Teacher Intake links is paused until you activate{' '}
                <strong>Studio Monthly ($13/mo)</strong> or <strong>Studio Yearly ($116/yr)</strong>.
              </p>

              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                <div className="text-[11px] font-semibold text-slate-800 uppercase tracking-wider">
                  Your Data Exports Are Always Unlocked
                </div>
                <div className="space-y-2">
                  <button
                    type="button"
                    disabled={backupBusy}
                    onClick={handleDownloadFullBackup}
                    className="w-full h-9 px-3.5 rounded-lg border border-blue-200 bg-blue-50 hover:bg-blue-100 text-xs font-semibold text-blue-800 inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
                  >
                    <DatabaseBackup className="w-3.5 h-3.5" />
                    {backupBusy ? 'Preparing Backup...' : 'Download Full Backup (.json)'}
                  </button>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      disabled={!activeBatch || activeBatch.students.length === 0}
                      onClick={handleExportCsv}
                      className="h-8 px-2.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-[11px] font-semibold text-slate-700 inline-flex items-center justify-center gap-1 disabled:opacity-40"
                    >
                      <FileDown className="w-3 h-3 text-blue-700" />
                      Students (CSV)
                    </button>
                    <button
                      type="button"
                      disabled={customers.length === 0}
                      onClick={handleExportCustomersCsv}
                      className="h-8 px-2.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-[11px] font-semibold text-slate-700 inline-flex items-center justify-center gap-1 disabled:opacity-40"
                    >
                      <FileDown className="w-3 h-3 text-blue-700" />
                      Customers (CSV)
                    </button>
                  </div>
                </div>
              </div>

              {lockoutPayMessage && (
                <div
                  className={`px-3.5 py-2.5 rounded-lg border text-xs ${
                    lockoutPayMessage.type === 'error'
                      ? 'bg-red-50 border-red-200 text-red-800'
                      : 'bg-blue-50 border-blue-200 text-blue-900'
                  }`}
                >
                  {lockoutPayMessage.text}
                </div>
              )}

              <div className="space-y-2">
                <button
                  type="button"
                  disabled={lockoutPayBusy !== null}
                  onClick={() => handleLockoutRazorpaySubscribe('monthly')}
                  className="w-full h-10 px-4 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center justify-center gap-2 disabled:opacity-50"
                >
                  <CreditCard className="w-4 h-4" />
                  {lockoutPayBusy === 'monthly'
                    ? lockoutPayStatus || 'Processing...'
                    : 'Subscribe Monthly — $13/mo'}
                </button>
                <button
                  type="button"
                  disabled={lockoutPayBusy !== null}
                  onClick={() => handleLockoutRazorpaySubscribe('yearly')}
                  className="w-full h-10 px-4 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold inline-flex items-center justify-center gap-2 disabled:opacity-50"
                >
                  <CreditCard className="w-4 h-4" />
                  {lockoutPayBusy === 'yearly'
                    ? lockoutPayStatus || 'Processing...'
                    : 'Subscribe Yearly — $116/yr (Save 26%)'}
                </button>
                <div className="grid grid-cols-2 gap-2 pt-0.5">
                  <button
                    type="button"
                    disabled={lockoutPayBusy !== null}
                    onClick={() => {
                      setTrialLockoutModalOpen(false);
                      setWorkspaceView('plans');
                    }}
                    className="h-9 px-3 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700"
                  >
                    Manual Upgrade / Plans
                  </button>
                  <button
                    type="button"
                    disabled={lockoutPayBusy !== null}
                    onClick={() => setTrialLockoutModalOpen(false)}
                    className="h-9 px-3 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-600"
                  >
                    Browse Exports
                  </button>
                </div>
              </div>
            </div>

            <div className="px-6 py-3 border-t border-slate-200 bg-slate-50 text-[11px] text-slate-600 flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5">
                <Headphones className="w-3.5 h-3.5 text-blue-700" />
                Activation &amp; Billing Helpline:
              </span>
              <a
                href={`tel:${supportPhone}`}
                className="font-mono font-semibold text-blue-700 hover:underline"
              >
                {supportPhone}
              </a>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
