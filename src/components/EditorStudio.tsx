import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  FileDown,
  Info,
  LogOut,
  Package,
  Pencil,
  Plus,
  Printer,
  RefreshCw,
  Search,
  Share2,
  ShoppingCart,
  Trash2,
  Upload,
  UserCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { createDefaultTemplate } from '../defaults';
import {
  AuthUser,
  CardElementId,
  CardTemplateConfig,
  CustomerRecord,
  ElementStyle,
  FormFieldsConfig,
  InventoryRecord,
  OrderRecord,
  SchoolBatch,
  StaffRecord,
  StudentRecord,
  SupportTicket,
  SupportTicketStatus,
  TextAlign,
} from '../types';
import { compressImageFile, renderCardToPngDataUrl } from '../utils/imageHelper';
import { DesignInspector, InspectorTab } from './DesignInspector';
import { FormattingRibbon } from './FormattingRibbon';
import { IdCardPreview } from './IdCardPreview';
import { ImportWorkspace } from './ImportWorkspace';
import {
  CustomersWorkspace,
  InventoryWorkspace,
  OrdersWorkspace,
  StaffWorkspace,
} from './OperationsWorkspaces';
import { PrintSheetModal } from './PrintSheetModal';
import { ShareModal } from './ShareModal';
import { SupportDeskWorkspace } from './SupportDeskWorkspace';
import { SupportModal } from './SupportModal';
import { TeacherPortal } from './TeacherPortal';

interface EditorStudioProps {
  token: string;
  user: AuthUser;
  supportPhone: string;
  platformNotice: string;
  onLogout: () => void;
  onSessionExpired: () => void;
}

type StudioTab =
  | 'overview'
  | 'customers'
  | 'staff'
  | 'inventory'
  | 'orders'
  | 'studio'
  | 'students'
  | 'import'
  | 'support';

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
  onLogout,
  onSessionExpired,
}) => {
  const studioName = user.businessName || user.fullName;
  const [batches, setBatches] = useState<SchoolBatch[]>([]);
  const [activeBatchId, setActiveBatchId] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [workspaceView, setWorkspaceView] = useState<StudioTab>('overview');
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>('background');
  const [selectedElement, setSelectedElement] = useState<CardElementId>('studentName');
  const [activeStudentId, setActiveStudentId] = useState<string>('');
  const [cardScale, setCardScale] = useState<number>(1);
  const [undoStack, setUndoStack] = useState<CardTemplateConfig[]>([]);

  const [customers, setCustomers] = useState<CustomerRecord[]>([]);
  const [staff, setStaff] = useState<StaffRecord[]>([]);
  const [inventory, setInventory] = useState<InventoryRecord[]>([]);
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [opsLoading, setOpsLoading] = useState(true);
  const [noticeDismissed, setNoticeDismissed] = useState(false);

  const [shareOpen, setShareOpen] = useState(false);
  const [printOpen, setPrintOpen] = useState(false);
  const [supportModalOpen, setSupportModalOpen] = useState(false);
  const [supportTickets, setSupportTickets] = useState<SupportTicket[]>([]);
  const [ticketsLoading, setTicketsLoading] = useState(false);
  const [teacherPreviewToken, setTeacherPreviewToken] = useState<string | null>(null);

  const [creatingBatch, setCreatingBatch] = useState(false);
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

  const fetchBatches = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      try {
        const res = await fetch('/api/studio/batches', { headers: authHeaders });
        if (res.status === 401) {
          onSessionExpired();
          return;
        }
        const body = await res.json();
        const list: SchoolBatch[] = body.batches || [];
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
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [authHeaders, onSessionExpired, activeBatchId]
  );

  const fetchSupportTickets = useCallback(
    async (silent = false) => {
      if (!silent) setTicketsLoading(true);
      try {
        const res = await fetch('/api/studio/support/tickets', { headers: authHeaders });
        if (res.status === 401) {
          onSessionExpired();
          return;
        }
        if (res.ok) {
          const body = await res.json();
          setSupportTickets(body.tickets || []);
        }
      } finally {
        if (!silent) setTicketsLoading(false);
      }
    },
    [authHeaders, onSessionExpired]
  );

  const fetchOperationsData = useCallback(
    async (silent = false) => {
      if (!silent) setOpsLoading(true);
      try {
        const [custRes, staffRes, invRes, ordRes] = await Promise.all([
          fetch('/api/customers', { headers: authHeaders }),
          fetch('/api/staff', { headers: authHeaders }),
          fetch('/api/inventory', { headers: authHeaders }),
          fetch('/api/orders', { headers: authHeaders }),
        ]);
        if (
          custRes.status === 401 ||
          staffRes.status === 401 ||
          invRes.status === 401 ||
          ordRes.status === 401
        ) {
          onSessionExpired();
          return;
        }
        const [custData, staffData, invData, ordData] = await Promise.all([
          custRes.ok ? custRes.json() : { customers: [] },
          staffRes.ok ? staffRes.json() : { staff: [] },
          invRes.ok ? invRes.json() : { items: [] },
          ordRes.ok ? ordRes.json() : { orders: [] },
        ]);
        setCustomers(custData.customers || []);
        setStaff(staffData.staff || []);
        setInventory(invData.items || []);
        setOrders(ordData.orders || []);
      } finally {
        if (!silent) setOpsLoading(false);
      }
    },
    [authHeaders, onSessionExpired]
  );

  useEffect(() => {
    fetchBatches();
    fetchSupportTickets();
    fetchOperationsData();
  }, [fetchBatches, fetchSupportTickets, fetchOperationsData]);

  useEffect(() => {
    const interval = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        fetchBatches(true);
        fetchSupportTickets(true);
        fetchOperationsData(true);
      }
    }, 10000);
    return () => window.clearInterval(interval);
  }, [fetchBatches, fetchSupportTickets, fetchOperationsData]);

  const apiMutate = useCallback(
    async <T,>(url: string, method: 'POST' | 'PATCH' | 'DELETE', payload?: unknown): Promise<T> => {
      const res = await fetch(url, {
        method,
        headers: authHeaders,
        body: payload !== undefined ? JSON.stringify(payload) : undefined,
      });
      if (res.status === 401) {
        onSessionExpired();
        throw new Error('Session expired. Please sign in again.');
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'Request failed.');
      }
      return data as T;
    },
    [authHeaders, onSessionExpired]
  );

  const handleCreateCustomer = async (
    payload: Omit<CustomerRecord, 'id' | 'userId' | 'createdAt' | 'updatedAt'>
  ) => {
    const data = await apiMutate<{ customer: CustomerRecord }>('/api/customers', 'POST', payload);
    setCustomers((prev) => [data.customer, ...prev]);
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
  };

  const handleDeleteCustomer = async (id: string) => {
    await apiMutate(`/api/customers/${encodeURIComponent(id)}`, 'DELETE');
    setCustomers((prev) => prev.filter((c) => c.id !== id));
  };

  const handleCreateStaff = async (
    payload: Omit<StaffRecord, 'id' | 'userId' | 'createdAt' | 'updatedAt'>
  ) => {
    const data = await apiMutate<{ member: StaffRecord }>('/api/staff', 'POST', payload);
    setStaff((prev) => [data.member, ...prev]);
  };

  const handleUpdateStaff = async (
    id: string,
    payload: Omit<StaffRecord, 'id' | 'userId' | 'createdAt' | 'updatedAt'>
  ) => {
    const data = await apiMutate<{ member: StaffRecord }>(
      `/api/staff/${encodeURIComponent(id)}`,
      'PATCH',
      payload
    );
    setStaff((prev) => prev.map((m) => (m.id === id ? data.member : m)));
  };

  const handleDeleteStaff = async (id: string) => {
    await apiMutate(`/api/staff/${encodeURIComponent(id)}`, 'DELETE');
    setStaff((prev) => prev.filter((m) => m.id !== id));
  };

  const handleCreateInventory = async (
    payload: Omit<InventoryRecord, 'id' | 'userId' | 'status' | 'createdAt' | 'updatedAt'>
  ) => {
    const data = await apiMutate<{ item: InventoryRecord }>('/api/inventory', 'POST', payload);
    setInventory((prev) => [data.item, ...prev]);
  };

  const handleUpdateInventory = async (
    id: string,
    payload: Omit<InventoryRecord, 'id' | 'userId' | 'status' | 'createdAt' | 'updatedAt'>
  ) => {
    const data = await apiMutate<{ item: InventoryRecord }>(
      `/api/inventory/${encodeURIComponent(id)}`,
      'PATCH',
      payload
    );
    setInventory((prev) => prev.map((i) => (i.id === id ? data.item : i)));
  };

  const handleDeleteInventory = async (id: string) => {
    await apiMutate(`/api/inventory/${encodeURIComponent(id)}`, 'DELETE');
    setInventory((prev) => prev.filter((i) => i.id !== id));
  };

  const handleCreateOrder = async (
    payload: Omit<OrderRecord, 'id' | 'userId' | 'orderNumber' | 'createdAt' | 'updatedAt'>
  ) => {
    const data = await apiMutate<{ order: OrderRecord }>('/api/orders', 'POST', payload);
    setOrders((prev) => [data.order, ...prev]);
  };

  const handleUpdateOrder = async (
    id: string,
    payload: Omit<OrderRecord, 'id' | 'userId' | 'orderNumber' | 'createdAt' | 'updatedAt'>
  ) => {
    const data = await apiMutate<{ order: OrderRecord }>(
      `/api/orders/${encodeURIComponent(id)}`,
      'PATCH',
      payload
    );
    setOrders((prev) => prev.map((o) => (o.id === id ? data.order : o)));
  };

  const handleDeleteOrder = async (id: string) => {
    await apiMutate(`/api/orders/${encodeURIComponent(id)}`, 'DELETE');
    setOrders((prev) => prev.filter((o) => o.id !== id));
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

  const studioTotals = useMemo(() => {
    const totalStudents = batches.reduce((sum, b) => sum + b.students.length, 0);
    const totalWithPhoto = batches.reduce(
      (sum, b) => sum + b.students.filter((s) => Boolean(s.photoUrl)).length,
      0
    );
    return { totalStudents, totalWithPhoto };
  }, [batches]);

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
        if (!res.ok) throw new Error('Save failed');
        setSaveState('saved');
      } catch {
        setSaveState('error');
      }
    },
    [authHeaders, onSessionExpired]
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
    [activeBatch, scheduleTemplateSave]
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
    if (!newSchoolName.trim()) return;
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
    if (res.ok) {
      const body = await res.json();
      const created = body.batch as SchoolBatch;
      setBatches((prev) => [created, ...prev]);
      setActiveBatchId(created.id);
      setCreatingBatch(false);
      setNewSchoolName('');
    }
  };

  const handleDeleteBatch = async (batchId: string) => {
    const res = await fetch(`/api/studio/batches/${encodeURIComponent(batchId)}`, {
      method: 'DELETE',
      headers: authHeaders,
    });
    if (res.ok) {
      setBatches((prev) => {
        const next = prev.filter((b) => b.id !== batchId);
        if (activeBatchId === batchId) {
          setActiveBatchId(next[0]?.id || '');
        }
        return next;
      });
    }
  };

  const handleTogglePause = async () => {
    if (!activeBatch) return;
    const nextPaused = !activeBatch.formPaused;
    setBatches((prev) =>
      prev.map((b) => (b.id === activeBatch.id ? { ...b, formPaused: nextPaused } : b))
    );
    await persistBatchPatch(activeBatch.id, { formPaused: nextPaused });
  };

  const handleRegenerateToken = async () => {
    if (!activeBatch) return;
    const res = await fetch(`/api/studio/batches/${encodeURIComponent(activeBatch.id)}`, {
      method: 'PATCH',
      headers: authHeaders,
      body: JSON.stringify({ regenerateToken: true }),
    });
    if (res.ok) {
      const body = await res.json();
      setBatches((prev) =>
        prev.map((b) => (b.id === activeBatch.id ? (body.batch as SchoolBatch) : b))
      );
    }
  };

  const handleAddStudentDirectly = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeBatch) return;
    const res = await fetch(
      `/api/studio/batches/${encodeURIComponent(activeBatch.id)}/students`,
      {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({ ...newStudentForm, submittedBy: studioName }),
      }
    );
    if (res.ok) {
      const body = await res.json();
      const created = body.student as StudentRecord;
      setBatches((prev) =>
        prev.map((b) =>
          b.id === activeBatch.id ? { ...b, students: [created, ...b.students] } : b
        )
      );
      setActiveStudentId(created.id);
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
        setEditingStudent(null);
      }
    } finally {
      setSavingStudentEdit(false);
    }
  };

  const handleDeleteStudent = async (studentId: string) => {
    if (!activeBatch) return;
    const res = await fetch(
      `/api/studio/batches/${encodeURIComponent(activeBatch.id)}/students/${encodeURIComponent(studentId)}`,
      { method: 'DELETE', headers: authHeaders }
    );
    if (res.ok) {
      setBatches((prev) =>
        prev.map((b) =>
          b.id === activeBatch.id
            ? { ...b, students: b.students.filter((s) => s.id !== studentId) }
            : b
        )
      );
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
    const csv = [headers.join(','), ...rows].join('\n');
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
  const isCardSuiteView =
    workspaceView === 'studio' || workspaceView === 'students' || workspaceView === 'import';

  const primaryNavTabs: { id: StudioTab; label: string; isActive: (v: StudioTab) => boolean }[] = [
    { id: 'overview', label: 'Dashboard', isActive: (v) => v === 'overview' },
    { id: 'customers', label: 'Customers', isActive: (v) => v === 'customers' },
    { id: 'staff', label: 'CAF Staff', isActive: (v) => v === 'staff' },
    { id: 'inventory', label: 'Inventory', isActive: (v) => v === 'inventory' },
    { id: 'orders', label: 'Orders', isActive: (v) => v === 'orders' },
    {
      id: 'studio',
      label: 'Card Studio',
      isActive: (v) => v === 'studio' || v === 'students' || v === 'import',
    },
    {
      id: 'support',
      label: openTicketsCount > 0 ? `Support (${openTicketsCount})` : 'Support',
      isActive: (v) => v === 'support',
    },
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
        <nav className="hidden lg:flex items-center gap-5 text-sm font-medium">
          {primaryNavTabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setWorkspaceView(tab.id)}
              className={`py-4 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                tab.isActive(workspaceView)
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
            onClick={() => {
              fetchBatches(true);
              fetchSupportTickets(true);
              fetchOperationsData(true);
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
            onClick={() => setShareOpen(true)}
            className="hidden xl:inline-flex h-9 px-3.5 rounded-lg border border-blue-200 bg-blue-50 hover:bg-blue-100 text-xs font-semibold text-blue-700 items-center gap-1.5 whitespace-nowrap shrink-0 disabled:opacity-40 transition-colors"
          >
            <Share2 className="w-3.5 h-3.5" />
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
            onClick={onLogout}
            title={`Sign out (${user.email})`}
            className="h-9 px-3 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 hover:text-slate-900 inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
          >
            <LogOut className="w-3.5 h-3.5 text-slate-500" />
            <span className="hidden sm:inline">Logout</span>
          </button>
        </div>
      </header>

      {/* Mobile / Tablet Navigation & Batch Strip */}
      <div className="no-print lg:hidden bg-white border-b border-slate-200 px-3 py-2 flex flex-wrap items-center justify-between gap-2 shrink-0">
        {isCardSuiteView && (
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
          {primaryNavTabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setWorkspaceView(tab.id)}
              className={`px-2.5 py-1 rounded text-xs font-medium whitespace-nowrap ${
                tab.isActive(workspaceView) ? 'bg-slate-900 text-white' : 'text-slate-600'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Card Studio Sub-Navigation Strip */}
      {isCardSuiteView && (
        <div className="no-print bg-slate-50 border-b border-slate-200 px-5 py-1.5 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-1.5">
            {(
              [
                { id: 'studio', label: 'Card Designer' },
                { id: 'students', label: `Students Roster (${activeBatch?.students.length || 0})` },
                { id: 'import', label: 'Import & Data' },
              ] as const
            ).map((sub) => (
              <button
                key={sub.id}
                type="button"
                onClick={() => setWorkspaceView(sub.id)}
                className={`h-7 px-3 rounded-md text-xs font-medium whitespace-nowrap transition-colors ${
                  workspaceView === sub.id
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:bg-white hover:text-slate-900'
                }`}
              >
                {sub.label}
              </button>
            ))}
          </div>
          {activeBatch && (
            <button
              type="button"
              onClick={() => setShareOpen(true)}
              className="xl:hidden h-7 px-2.5 rounded-md border border-blue-200 bg-blue-50 text-xs font-semibold text-blue-700 inline-flex items-center gap-1"
            >
              <Share2 className="w-3 h-3" />
              Share Teacher Form
            </button>
          )}
        </div>
      )}

      {/* Main Studio Body */}
      <div className="no-print flex-1 flex min-h-0 overflow-hidden">
        {/* Left Sidebar: School Batches & Preview Switcher (shown in Card Studio suite) */}
        {isCardSuiteView && (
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
              onClick={() => setCreatingBatch((v) => !v)}
              title="Create new school batch"
              className="w-7 h-7 rounded-md bg-slate-900 text-white hover:bg-slate-800 flex items-center justify-center shrink-0 transition-colors"
            >
              <Plus className="w-4 h-4" />
            </button>
          </div>

          {creatingBatch && (
            <form
              onSubmit={handleCreateBatch}
              className="p-3 border-b border-slate-200 bg-slate-50 space-y-2"
            >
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
                  onClick={() => setCreatingBatch(false)}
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
            loading={opsLoading}
            onCreate={handleCreateCustomer}
            onUpdate={handleUpdateCustomer}
            onDelete={handleDeleteCustomer}
          />
        ) : workspaceView === 'staff' ? (
          <StaffWorkspace
            staff={staff}
            loading={opsLoading}
            onCreate={handleCreateStaff}
            onUpdate={handleUpdateStaff}
            onDelete={handleDeleteStaff}
          />
        ) : workspaceView === 'inventory' ? (
          <InventoryWorkspace
            items={inventory}
            loading={opsLoading}
            onCreate={handleCreateInventory}
            onUpdate={handleUpdateInventory}
            onDelete={handleDeleteInventory}
          />
        ) : workspaceView === 'orders' ? (
          <OrdersWorkspace
            orders={orders}
            customers={customers}
            loading={opsLoading}
            onCreate={handleCreateOrder}
            onUpdate={handleUpdateOrder}
            onDelete={handleDeleteOrder}
          />
        ) : workspaceView === 'support' ? (
          <SupportDeskWorkspace
            tickets={supportTickets}
            loading={ticketsLoading}
            onUpdateTicket={handleUpdateSupportTicket}
            onDeleteTicket={handleDeleteSupportTicket}
            onOpenNewTicketModal={() => setSupportModalOpen(true)}
          />
        ) : workspaceView === 'overview' ? (
          /* 1. PERSONALIZED MULTI-USER DASHBOARD OVERVIEW */
          <main className="flex-1 overflow-y-auto p-6 bg-[#F8FAFC]">
            <div className="max-w-6xl mx-auto space-y-6">
              {platformNotice && !noticeDismissed && (
                <div className="px-4 py-3 rounded-xl bg-blue-50 border border-blue-200 text-xs text-blue-900 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <Info className="w-4 h-4 text-blue-700 shrink-0" />
                    <span>{platformNotice}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setNoticeDismissed(true)}
                    className="text-blue-700 hover:text-blue-950"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-xs flex flex-wrap items-center justify-between gap-4">
                <div>
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-blue-700">
                    Private Account Workspace · <span className="font-mono">{user.id}</span>
                  </div>
                  <h1 className="text-2xl font-bold text-slate-900 font-display mt-1">
                    Welcome, {user.fullName}
                  </h1>
                  <p className="text-xs text-slate-500 mt-1">
                    {studioName} · All customers, CAF staff, inventory, orders, and ID batches shown
                    here are strictly private to your account ({user.email}).
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {activeBatch && (
                    <button
                      type="button"
                      onClick={() => setShareOpen(true)}
                      className="h-9 px-3.5 rounded-lg border border-blue-200 bg-blue-50 text-xs font-semibold text-blue-700 hover:bg-blue-100"
                    >
                      Send Teacher Portal Link
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setWorkspaceView('studio')}
                    className="h-9 px-4 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold"
                  >
                    Open Card Studio
                  </button>
                </div>
              </div>

              {/* Unified SaaS KPI Strip */}
              <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
                <button
                  type="button"
                  onClick={() => setWorkspaceView('customers')}
                  className="bg-white border border-slate-200 hover:border-blue-300 rounded-2xl p-5 shadow-xs text-left transition-colors"
                >
                  <div className="flex items-center justify-between text-[11px] uppercase tracking-wider text-slate-500 font-semibold">
                    <span>Customers</span>
                    <Users className="w-3.5 h-3.5 text-blue-700" />
                  </div>
                  <div className="text-3xl font-bold text-slate-900 font-display tabular-nums mt-2">
                    {customers.length}
                  </div>
                  <div className="text-[11px] text-blue-700 font-medium mt-1">Manage directory</div>
                </button>

                <button
                  type="button"
                  onClick={() => setWorkspaceView('staff')}
                  className="bg-white border border-slate-200 hover:border-blue-300 rounded-2xl p-5 shadow-xs text-left transition-colors"
                >
                  <div className="flex items-center justify-between text-[11px] uppercase tracking-wider text-slate-500 font-semibold">
                    <span>CAF Staff</span>
                    <UserCheck className="w-3.5 h-3.5 text-blue-700" />
                  </div>
                  <div className="text-3xl font-bold text-slate-900 font-display tabular-nums mt-2">
                    {staff.length}
                  </div>
                  <div className="text-[11px] text-blue-700 font-medium mt-1">Team &amp; shifts</div>
                </button>

                <button
                  type="button"
                  onClick={() => setWorkspaceView('inventory')}
                  className="bg-white border border-slate-200 hover:border-blue-300 rounded-2xl p-5 shadow-xs text-left transition-colors"
                >
                  <div className="flex items-center justify-between text-[11px] uppercase tracking-wider text-slate-500 font-semibold">
                    <span>Inventory SKUs</span>
                    <Package className="w-3.5 h-3.5 text-blue-700" />
                  </div>
                  <div className="text-3xl font-bold text-slate-900 font-display tabular-nums mt-2">
                    {inventory.length}
                  </div>
                  <div className="text-[11px] text-amber-600 font-medium mt-1 tabular-nums">
                    {inventory.filter((i) => i.status !== 'in_stock').length} low/out alerts
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setWorkspaceView('orders')}
                  className="bg-white border border-slate-200 hover:border-blue-300 rounded-2xl p-5 shadow-xs text-left transition-colors"
                >
                  <div className="flex items-center justify-between text-[11px] uppercase tracking-wider text-slate-500 font-semibold">
                    <span>Orders</span>
                    <ShoppingCart className="w-3.5 h-3.5 text-blue-700" />
                  </div>
                  <div className="text-3xl font-bold text-blue-700 font-display tabular-nums mt-2">
                    {orders.length}
                  </div>
                  <div className="text-[11px] text-slate-500 font-medium mt-1 tabular-nums">
                    {orders.filter((o) => o.status === 'pending' || o.status === 'processing').length}{' '}
                    in progress
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setWorkspaceView('students')}
                  className="col-span-2 lg:col-span-1 bg-white border border-slate-200 hover:border-blue-300 rounded-2xl p-5 shadow-xs text-left transition-colors"
                >
                  <div className="text-[11px] uppercase tracking-wider text-slate-500 font-semibold">
                    ID Card Records
                  </div>
                  <div className="text-3xl font-bold text-slate-900 font-display tabular-nums mt-2">
                    {studioTotals.totalStudents}
                  </div>
                  <div className="text-[11px] text-slate-500 font-medium mt-1 tabular-nums">
                    {batches.length} {batches.length === 1 ? 'batch' : 'batches'} ·{' '}
                    {studioTotals.totalWithPhoto} photos
                  </div>
                </button>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                {/* Recent Orders */}
                <div className="bg-white border border-slate-200 rounded-2xl shadow-xs overflow-hidden">
                  <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
                    <h2 className="text-sm font-semibold text-slate-900 font-display">
                      Recent Orders
                    </h2>
                    <button
                      type="button"
                      onClick={() => setWorkspaceView('orders')}
                      className="text-xs font-semibold text-blue-700 hover:underline"
                    >
                      View All Orders
                    </button>
                  </div>
                  {orders.length === 0 ? (
                    <div className="p-8 text-center text-xs text-slate-500">
                      No orders created yet. Open Order Management to log your first print job.
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-100">
                      {orders.slice(0, 5).map((o) => (
                        <div
                          key={o.id}
                          className="px-5 py-3 flex items-center justify-between gap-3 hover:bg-slate-50"
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-slate-900 truncate">
                              {o.orderNumber} · {o.customerName}
                            </div>
                            <div className="text-[11px] text-slate-500 truncate mt-0.5">
                              {o.itemSummary} · Qty {o.quantity}
                            </div>
                          </div>
                          <span className="text-xs font-semibold capitalize text-blue-700 shrink-0">
                            {o.status}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Recent Teacher / Student Submissions */}
                <div className="bg-white border border-slate-200 rounded-2xl shadow-xs overflow-hidden">
                  <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
                    <h2 className="text-sm font-semibold text-slate-900 font-display">
                      {activeBatch
                        ? `Recent ID Entries · ${activeBatch.schoolName}`
                        : 'ID Card Batches'}
                    </h2>
                    <button
                      type="button"
                      onClick={() => setWorkspaceView('students')}
                      className="text-xs font-semibold text-blue-700 hover:underline"
                    >
                      Manage Roster
                    </button>
                  </div>
                  {!activeBatch || activeBatch.students.length === 0 ? (
                    <div className="p-8 text-center text-xs text-slate-500">
                      No student ID entries yet. Open Card Studio to import data or share a teacher link.
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-100">
                      {activeBatch.students.slice(0, 5).map((st) => (
                        <div
                          key={st.id}
                          className="px-5 py-3 flex items-center justify-between gap-4 hover:bg-slate-50"
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-slate-900 truncate">
                              {st.fullName}
                            </div>
                            <div className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                              {st.className} · {st.rollNumber}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              setActiveStudentId(st.id);
                              setWorkspaceView('studio');
                            }}
                            className="h-7 px-3 rounded-md border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-800 shrink-0"
                          >
                            Preview Card
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          </main>
        ) : !activeBatch ? (
          <main className="flex-1 flex items-center justify-center p-8 text-sm text-slate-500 bg-[#F8FAFC]">
            Create or select a school batch in the left sidebar to start designing ID cards.
          </main>
        ) : workspaceView === 'import' ? (
          /* 2. IMPORT & DATA VIEW */
          <ImportWorkspace
            batch={activeBatch}
            authHeaders={authHeaders}
            onBatchUpdated={(updated) =>
              setBatches((prev) => prev.map((b) => (b.id === updated.id ? updated : b)))
            }
            onSessionExpired={onSessionExpired}
            onExportCsv={handleExportCsv}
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
                    onClick={() => setAddingStudent((v) => !v)}
                    className="h-9 px-3.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5"
                  >
                    <UserPlus className="w-3.5 h-3.5 text-blue-700" />
                    Add Student
                  </button>
                  <button
                    type="button"
                    onClick={handleExportCsv}
                    disabled={activeBatch.students.length === 0}
                    className="h-9 px-3.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 disabled:opacity-40"
                  >
                    <FileDown className="w-3.5 h-3.5 text-blue-700" />
                    Export CSV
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
                                onClick={() => setEditingStudent({ ...st })}
                                className="p-1.5 rounded border border-slate-200 text-slate-500 hover:text-slate-900 hover:bg-slate-50"
                                title="Edit / Fix Student"
                              >
                                <Pencil className="w-3.5 h-3.5 inline" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteStudent(st.id)}
                                className="p-1.5 rounded border border-slate-200 text-slate-500 hover:text-red-600 hover:bg-red-50"
                                title="Delete student"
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
          authToken={token}
          supportPhone={supportPhone}
          onClose={() => setSupportModalOpen(false)}
          onTicketCreated={() => fetchSupportTickets(true)}
        />
      )}
    </div>
  );
};
