import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Camera,
  CheckCircle2,
  FileDown,
  Globe,
  Headphones,
  Mic,
  MicOff,
  Pencil,
  RefreshCw,
  Search,
  Trash2,
  Upload,
  UserPlus,
  X,
} from 'lucide-react';
import { LANGUAGE_OPTIONS, SUPPORT_PHONE } from '../defaults';
import { StudentRecord, SupportedLanguage, TeacherPortalBatchData } from '../types';
import { parseApiJson } from '../utils/apiClient';
import { compressImageFile } from '../utils/imageHelper';
import { SupportModal } from './SupportModal';

interface TeacherPortalProps {
  shareToken: string;
  previewBannerOnClose?: () => void;
}

const BLOOD_GROUPS = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];

const EMPTY_FORM = {
  fullName: '',
  className: '',
  rollNumber: '',
  fatherName: '',
  motherName: '',
  dob: '',
  bloodGroup: '',
  phone: '',
  address: '',
  photoUrl: '',
  submittedBy: '',
};

const PORTAL_COPY: Record<
  SupportedLanguage,
  {
    submittedLabel: string;
    refresh: string;
    addStudent: string;
    editStudent: string;
    photoTitle: string;
    uploadPhoto: string;
    takePhoto: string;
    remove: string;
    voiceBtn: string;
    voiceListening: string;
    fullName: string;
    className: string;
    rollNumber: string;
    fatherName: string;
    motherName: string;
    dob: string;
    bloodGroup: string;
    phone: string;
    address: string;
    submittedBy: string;
    submitBtn: string;
    saveChangesBtn: string;
    cancel: string;
    rosterTitle: string;
    rosterSubtitle: string;
    searchPlaceholder: string;
    editBtn: string;
    exportCsv: string;
    exportJson: string;
    noStudents: string;
  }
> = {
  en: {
    submittedLabel: 'Submitted',
    refresh: 'Refresh',
    addStudent: 'Add Student Record',
    editStudent: 'Edit Student Details',
    photoTitle: 'Student Portrait Photo',
    uploadPhoto: 'Upload Photo',
    takePhoto: 'Use Camera',
    remove: 'Remove',
    voiceBtn: 'Voice Fill',
    voiceListening: 'Listening... Tap to stop',
    fullName: 'Student Full Name',
    className: 'Class / Grade & Section',
    rollNumber: 'ID / Roll Number',
    fatherName: "Father's Name",
    motherName: "Mother's Name",
    dob: 'Date of Birth',
    bloodGroup: 'Blood Group',
    phone: 'Guardian / Emergency Phone',
    address: 'Residential Address',
    submittedBy: 'Submitted By (Teacher Name)',
    submitBtn: 'Submit Student Record',
    saveChangesBtn: 'Save Changes',
    cancel: 'Cancel',
    rosterTitle: 'Submitted Student Roster',
    rosterSubtitle: 'Verify entered students below or click Edit to correct any details.',
    searchPlaceholder: 'Search name, class, ID...',
    editBtn: 'Edit',
    exportCsv: 'Export CSV',
    exportJson: 'Export JSON',
    noStudents: 'No students submitted yet. Use the form to add your first record.',
  },
  hi: {
    submittedLabel: 'दर्ज छात्र',
    refresh: 'रिफ्रेश',
    addStudent: 'नया छात्र विवरण जोड़ें',
    editStudent: 'छात्र विवरण संपादित करें',
    photoTitle: 'छात्र की पासपोर्ट फ़ोटो',
    uploadPhoto: 'फ़ोटो चुनें',
    takePhoto: 'कैमरा खोलें',
    remove: 'हटाएँ',
    voiceBtn: 'बोलकर भरें',
    voiceListening: 'सुन रहे हैं... रोकने के लिए दबाएँ',
    fullName: 'छात्र का पूरा नाम',
    className: 'कक्षा एवं वर्ग',
    rollNumber: 'रोल / आईडी नंबर',
    fatherName: 'पिता का नाम',
    motherName: 'माता का नाम',
    dob: 'जन्मतिथि',
    bloodGroup: 'ब्लड ग्रुप',
    phone: 'अभिभावक का फ़ोन नंबर',
    address: 'निवास पता',
    submittedBy: 'शिक्षक का नाम (वैकल्पिक)',
    submitBtn: 'छात्र विवरण सबमिट करें',
    saveChangesBtn: 'बदलाव सहेजें',
    cancel: 'रद्द करें',
    rosterTitle: 'दर्ज किए गए छात्र',
    rosterSubtitle: 'नीचे कुल संख्या देखें और किसी भी गलती को सुधारने के लिए Edit दबाएँ।',
    searchPlaceholder: 'नाम, कक्षा या रोल नंबर खोजें...',
    editBtn: 'संपादित करें',
    exportCsv: 'CSV डाउनलोड',
    exportJson: 'JSON बैकअप',
    noStudents: 'अभी तक कोई छात्र दर्ज नहीं हुआ है। फ़ॉर्म से पहला छात्र जोड़ें।',
  },
  es: {
    submittedLabel: 'Registrados',
    refresh: 'Actualizar',
    addStudent: 'Agregar Estudiante',
    editStudent: 'Editar Datos del Estudiante',
    photoTitle: 'Fotografía del Estudiante',
    uploadPhoto: 'Subir Foto',
    takePhoto: 'Usar Cámara',
    remove: 'Quitar',
    voiceBtn: 'Dictar por Voz',
    voiceListening: 'Escuchando... Toca para parar',
    fullName: 'Nombre Completo',
    className: 'Curso / Grado',
    rollNumber: 'N.º de Matrícula',
    fatherName: 'Nombre del Padre',
    motherName: 'Nombre de la Madre',
    dob: 'Fecha de Nacimiento',
    bloodGroup: 'Grupo Sanguíneo',
    phone: 'Teléfono de Contacto',
    address: 'Dirección',
    submittedBy: 'Enviado por (Docente)',
    submitBtn: 'Enviar Registro',
    saveChangesBtn: 'Guardar Cambios',
    cancel: 'Cancelar',
    rosterTitle: 'Estudiantes Registrados',
    rosterSubtitle: 'Verifica el total y haz clic en Editar para corregir cualquier dato.',
    searchPlaceholder: 'Buscar nombre, curso o ID...',
    editBtn: 'Editar',
    exportCsv: 'Exportar CSV',
    exportJson: 'Exportar JSON',
    noStudents: 'Aún no hay registros. Usa el formulario para comenzar.',
  },
  fr: {
    submittedLabel: 'Enregistrés',
    refresh: 'Actualiser',
    addStudent: 'Ajouter un Élève',
    editStudent: "Modifier l'Élève",
    photoTitle: "Photo d'Identité",
    uploadPhoto: 'Importer Photo',
    takePhoto: 'Caméra',
    remove: 'Retirer',
    voiceBtn: 'Dictée Vocale',
    voiceListening: 'Écoute... Appuyez pour arrêter',
    fullName: 'Nom Complet',
    className: 'Classe',
    rollNumber: 'Numéro / Matricule',
    fatherName: 'Nom du Père',
    motherName: 'Nom de la Mère',
    dob: 'Date de Naissance',
    bloodGroup: 'Groupe Sanguin',
    phone: 'Téléphone Tuteur',
    address: 'Adresse',
    submittedBy: 'Soumis par (Enseignant)',
    submitBtn: 'Enregistrer',
    saveChangesBtn: 'Mettre à jour',
    cancel: 'Annuler',
    rosterTitle: 'Liste des Élèves Soumis',
    rosterSubtitle: 'Vérifiez les entrées ci-dessous ou cliquez sur Modifier.',
    searchPlaceholder: 'Rechercher nom, classe, ID...',
    editBtn: 'Modifier',
    exportCsv: 'Exporter CSV',
    exportJson: 'Exporter JSON',
    noStudents: "Aucun élève enregistré pour l'instant.",
  },
  ar: {
    submittedLabel: 'تم التسجيل',
    refresh: 'تحديث',
    addStudent: 'إضافة بيانات طالب',
    editStudent: 'تعديل بيانات الطالب',
    photoTitle: 'صورة الطالب الشخصية',
    uploadPhoto: 'رفع صورة',
    takePhoto: 'الكاميرا',
    remove: 'حذف',
    voiceBtn: 'إدخال صوتي',
    voiceListening: 'جارٍ الاستماع... اضغط للإيقاف',
    fullName: 'الاسم الكامل للطالب',
    className: 'الصف والشعبة',
    rollNumber: 'الرقم الأكاديمي',
    fatherName: 'اسم الأب',
    motherName: 'اسم الأم',
    dob: 'تاريخ الميلاد',
    bloodGroup: 'فصيلة الدم',
    phone: 'هاتف ولي الأمر',
    address: 'العنوان',
    submittedBy: 'اسم المعلم (اختياري)',
    submitBtn: 'حفظ بيانات الطالب',
    saveChangesBtn: 'حفظ التعديلات',
    cancel: 'إلغاء',
    rosterTitle: 'قائمة الطلاب المسجلين',
    rosterSubtitle: 'تحقق من عدد الطلاب واضغط تعديل لتصحيح أي بيانات.',
    searchPlaceholder: 'ابحث بالاسم أو الصف أو الرقم...',
    editBtn: 'تعديل',
    exportCsv: 'تصدير CSV',
    exportJson: 'نسخة JSON',
    noStudents: 'لم يتم تسجيل أي طالب بعد.',
  },
  pt: {
    submittedLabel: 'Enviados',
    refresh: 'Atualizar',
    addStudent: 'Adicionar Aluno',
    editStudent: 'Editar Dados do Aluno',
    photoTitle: 'Foto do Aluno',
    uploadPhoto: 'Enviar Foto',
    takePhoto: 'Usar Câmera',
    remove: 'Remover',
    voiceBtn: 'Preencher por Voz',
    voiceListening: 'Ouvindo... Toque para parar',
    fullName: 'Nome Completo',
    className: 'Turma / Série',
    rollNumber: 'Matrícula / ID',
    fatherName: 'Nome do Pai',
    motherName: 'Nome da Mãe',
    dob: 'Data de Nascimento',
    bloodGroup: 'Tipo Sanguíneo',
    phone: 'Telefone do Responsável',
    address: 'Endereço',
    submittedBy: 'Enviado por (Professor)',
    submitBtn: 'Enviar Registro',
    saveChangesBtn: 'Salvar Alterações',
    cancel: 'Cancelar',
    rosterTitle: 'Alunos Registrados',
    rosterSubtitle: 'Confira a lista abaixo e clique em Editar para corrigir dados.',
    searchPlaceholder: 'Buscar nome, turma, ID...',
    editBtn: 'Editar',
    exportCsv: 'Exportar CSV',
    exportJson: 'Exportar JSON',
    noStudents: 'Nenhum aluno registrado ainda.',
  },
  bn: {
    submittedLabel: 'জমা হয়েছে',
    refresh: 'রিফ্রেশ',
    addStudent: 'শিক্ষার্থীর তথ্য যোগ করুন',
    editStudent: 'তথ্য সম্পাদনা করুন',
    photoTitle: 'শিক্ষার্থীর ছবি',
    uploadPhoto: 'ছবি আপলোড',
    takePhoto: 'ক্যামেরা',
    remove: 'মুছুন',
    voiceBtn: 'ভয়েস ইনপুট',
    voiceListening: 'শুনছি... বন্ধ করতে ক্লিক করুন',
    fullName: 'শিক্ষার্থীর পূর্ণ নাম',
    className: 'শ্রেণি ও শাখা',
    rollNumber: 'রোল / আইডি নম্বর',
    fatherName: 'পিতার নাম',
    motherName: 'মাতার নাম',
    dob: 'জন্ম তারিখ',
    bloodGroup: 'রক্তের গ্রুপ',
    phone: 'অভিভাবকের ফোন',
    address: 'ঠিকানা',
    submittedBy: 'শিক্ষকের নাম (ঐচ্ছিক)',
    submitBtn: 'তথ্য জমা দিন',
    saveChangesBtn: 'পরিবর্তন সংরক্ষণ',
    cancel: 'বাতিল',
    rosterTitle: 'জমা দেওয়া শিক্ষার্থীর তালিকা',
    rosterSubtitle: 'মোট সংখ্যা দেখুন এবং যেকোনো তথ্য সংশোধনে Edit চাপুন।',
    searchPlaceholder: 'নাম, শ্রেণি বা রোল খুঁজুন...',
    editBtn: 'সম্পাদনা',
    exportCsv: 'CSV ডাউনলোড',
    exportJson: 'JSON ব্যাকআপ',
    noStudents: 'এখনো কোনো শিক্ষার্থীর তথ্য জমা হয়নি।',
  },
  id: {
    submittedLabel: 'Tercatat',
    refresh: 'Segarkan',
    addStudent: 'Tambah Data Siswa',
    editStudent: 'Ubah Data Siswa',
    photoTitle: 'Foto Siswa',
    uploadPhoto: 'Unggah Foto',
    takePhoto: 'Kamera',
    remove: 'Hapus',
    voiceBtn: 'Input Suara',
    voiceListening: 'Mendengarkan... Ketuk untuk berhenti',
    fullName: 'Nama Lengkap Siswa',
    className: 'Kelas / Jurusan',
    rollNumber: 'Nomor Induk / NIS',
    fatherName: 'Nama Ayah',
    motherName: 'Nama Ibu',
    dob: 'Tanggal Lahir',
    bloodGroup: 'Golongan Darah',
    phone: 'Telepon Wali',
    address: 'Alamat',
    submittedBy: 'Diisi oleh (Guru)',
    submitBtn: 'Simpan Data Siswa',
    saveChangesBtn: 'Simpan Perubahan',
    cancel: 'Batal',
    rosterTitle: 'Daftar Siswa Terdaftar',
    rosterSubtitle: 'Periksa jumlah siswa di bawah atau klik Edit untuk memperbaiki data.',
    searchPlaceholder: 'Cari nama, kelas, NIS...',
    editBtn: 'Edit',
    exportCsv: 'Ekspor CSV',
    exportJson: 'Ekspor JSON',
    noStudents: 'Belum ada data siswa yang dikirim.',
  },
};

export const TeacherPortal: React.FC<TeacherPortalProps> = ({
  shareToken,
  previewBannerOnClose,
}) => {
  const [data, setData] = useState<TeacherPortalBatchData | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [lang, setLang] = useState<SupportedLanguage>('en');

  const [form, setForm] = useState(EMPTY_FORM);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const [listening, setListening] = useState(false);
  const [voiceTranscript, setVoiceTranscript] = useState('');
  const recognitionRef = useRef<{ stop: () => void } | null>(null);

  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const [supportOpen, setSupportOpen] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const t = PORTAL_COPY[lang];

  const fetchPortalData = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const res = await fetch(`/api/portal/${encodeURIComponent(shareToken)}`);
      const body = await parseApiJson<TeacherPortalBatchData & { error?: string }>(res);
      if (!res.ok) {
        throw new Error(body.error || 'Unable to load school intake form.');
      }
      setData(body as TeacherPortalBatchData);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Unable to connect to school portal.');
    } finally {
      setLoading(false);
    }
  }, [shareToken]);

  useEffect(() => {
    fetchPortalData();
  }, [fetchPortalData]);

  useEffect(() => {
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop());
      }
      if (recognitionRef.current) {
        try {
          recognitionRef.current.stop();
        } catch {
          // ignore
        }
      }
    };
  }, []);

  const filteredStudents = useMemo(() => {
    if (!data) return [];
    const q = searchQuery.trim().toLowerCase();
    if (!q) return data.students;
    return data.students.filter(
      (s) =>
        s.fullName.toLowerCase().includes(q) ||
        s.className.toLowerCase().includes(q) ||
        s.rollNumber.toLowerCase().includes(q) ||
        s.fatherName.toLowerCase().includes(q)
    );
  }, [data, searchQuery]);

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setFeedback(null);
    try {
      const compressed = await compressImageFile(file, 540, 'image/jpeg', 0.85);
      setForm((prev) => ({ ...prev, photoUrl: compressed }));
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to upload photo.',
      });
    }
  };

  const openCamera = async () => {
    setCameraError('');
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setCameraError('Camera access is not available in this browser.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 720 } },
        audio: false,
      });
      streamRef.current = stream;
      setCameraOpen(true);
      window.setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => {});
        }
      }, 60);
    } catch {
      setCameraError('Camera permission denied. You can upload a photo from your gallery instead.');
    }
  };

  const closeCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((tr) => tr.stop());
      streamRef.current = null;
    }
    setCameraOpen(false);
  };

  const captureCameraSnapshot = () => {
    const video = videoRef.current;
    if (!video) return;
    const canvas = document.createElement('canvas');
    const w = 480;
    const h = 560;
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const vw = video.videoWidth || w;
    const vh = video.videoHeight || h;
    const scale = Math.max(w / vw, h / vh);
    const dw = vw * scale;
    const dh = vh * scale;
    ctx.drawImage(video, (w - dw) / 2, (h - dh) / 2, dw, dh);
    const jpeg = canvas.toDataURL('image/jpeg', 0.86);
    setForm((prev) => ({ ...prev, photoUrl: jpeg }));
    closeCamera();
  };

  const parseVoiceTranscript = (spoken: string) => {
    const text = spoken.trim();
    if (!text) return;
    const extract = (patterns: RegExp[]): string | null => {
      for (const p of patterns) {
        const m = text.match(p);
        if (m && m[1]) return m[1].trim();
      }
      return null;
    };

    const name = extract([
      /(?:student\s*name|name|naam|नाम)\s*(?:is|hai|:)?\s*([^,;.\n]+?)(?=\s+(?:class|roll|father|mother|phone|mobile|address|dob|blood|कक्षा|रोल|पिता|माता|$))/i,
      /(?:name|naam|नाम)\s*(?:is|hai|:)?\s*([^,;.\n]+)/i,
    ]);
    const cls = extract([
      /(?:class|grade|section|कक्षा)\s*(?:is|hai|:)?\s*([a-zA-Z0-9\u0900-\u097F\s-]{1,20}?)(?=\s+(?:roll|father|mother|phone|mobile|address|dob|$))/i,
    ]);
    const roll = extract([
      /(?:roll\s*(?:no|number)?|id\s*(?:no|number)?|रोल(?:\s*नंबर)?)\s*(?:is|hai|:)?\s*([a-zA-Z0-9_-]{1,24})/i,
    ]);
    const father = extract([
      /(?:father(?:'s)?\s*name|father|pita|पिता(?:\s*का\s*नाम)?)\s*(?:is|hai|:)?\s*([^,;.\n]+?)(?=\s+(?:mother|class|roll|phone|mobile|address|dob|$))/i,
    ]);
    const mother = extract([
      /(?:mother(?:'s)?\s*name|mother|mata|माता(?:\s*का\s*नाम)?)\s*(?:is|hai|:)?\s*([^,;.\n]+?)(?=\s+(?:father|class|roll|phone|mobile|address|dob|$))/i,
    ]);
    const phone = extract([
      /(?:phone|mobile|contact|फ़ोन|मोबाइल)\s*(?:no|number|is|hai|:)?\s*(\+?[0-9\s-]{7,18})/i,
    ]);

    setForm((prev) => ({
      ...prev,
      fullName:
        name ||
        (prev.fullName ? prev.fullName : !cls && !roll && !father && !phone ? text : prev.fullName),
      className: cls || prev.className,
      rollNumber: roll || prev.rollNumber,
      fatherName: father || prev.fatherName,
      motherName: mother || prev.motherName,
      phone: phone ? phone.trim() : prev.phone,
    }));
  };

  const toggleVoiceInput = () => {
    if (listening && recognitionRef.current) {
      recognitionRef.current.stop();
      setListening(false);
      return;
    }

    const win = window as unknown as {
      SpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        continuous: boolean;
        onresult: (ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
        onerror: () => void;
        onend: () => void;
        start: () => void;
        stop: () => void;
      };
      webkitSpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        continuous: boolean;
        onresult: (ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
        onerror: () => void;
        onend: () => void;
        start: () => void;
        stop: () => void;
      };
    };

    const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!SpeechRec) {
      setFeedback({
        type: 'error',
        text: 'Voice dictation is not supported on this browser. Please type details below.',
      });
      return;
    }

    const rec = new SpeechRec();
    rec.lang =
      lang === 'hi'
        ? 'hi-IN'
        : lang === 'ar'
          ? 'ar-SA'
          : lang === 'es'
            ? 'es-ES'
            : lang === 'fr'
              ? 'fr-FR'
              : 'en-IN';
    rec.interimResults = true;
    rec.continuous = false;
    rec.onresult = (ev) => {
      let combined = '';
      for (let i = 0; i < ev.results.length; i++) {
        combined += ev.results[i][0].transcript + ' ';
      }
      setVoiceTranscript(combined.trim());
      parseVoiceTranscript(combined);
    };
    rec.onerror = () => {
      setListening(false);
    };
    rec.onend = () => {
      setListening(false);
    };
    recognitionRef.current = rec;
    setVoiceTranscript('');
    setListening(true);
    rec.start();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!data || data.formPaused) return;
    setFeedback(null);
    setSubmitting(true);

    try {
      const url = editingId
        ? `/api/portal/${encodeURIComponent(shareToken)}/students/${encodeURIComponent(editingId)}`
        : `/api/portal/${encodeURIComponent(shareToken)}/students`;
      const method = editingId ? 'PATCH' : 'POST';

      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      });
      const body = await parseApiJson<{ student?: StudentRecord; error?: string }>(res);
      if (!res.ok || !body.student) {
        throw new Error(body.error || 'Could not save student details.');
      }

      const saved = body.student;
      setData((prev) => {
        if (!prev) return prev;
        if (editingId) {
          return {
            ...prev,
            students: prev.students.map((s) => (s.id === editingId ? saved : s)),
          };
        }
        return {
          ...prev,
          students: [saved, ...prev.students],
        };
      });

      setFeedback({
        type: 'success',
        text: editingId
          ? `Updated record for ${saved.fullName}.`
          : `Saved ${saved.fullName} to ${data.schoolName} roster.`,
      });
      setForm((prev) => ({
        ...EMPTY_FORM,
        className: editingId ? '' : prev.className,
        submittedBy: prev.submittedBy,
      }));
      setEditingId(null);
      setVoiceTranscript('');
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to save entry.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const startEditing = (student: StudentRecord) => {
    setEditingId(student.id);
    setForm({
      fullName: student.fullName,
      className: student.className,
      rollNumber: student.rollNumber,
      fatherName: student.fatherName || '',
      motherName: student.motherName || '',
      dob: student.dob,
      bloodGroup: student.bloodGroup,
      phone: student.phone,
      address: student.address,
      photoUrl: student.photoUrl,
      submittedBy: student.submittedBy,
    });
    setFeedback(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const cancelEditing = () => {
    setEditingId(null);
    setForm((prev) => ({ ...EMPTY_FORM, submittedBy: prev.submittedBy }));
    setFeedback(null);
  };

  const handleDelete = async (studentId: string) => {
    try {
      const res = await fetch(
        `/api/portal/${encodeURIComponent(shareToken)}/students/${encodeURIComponent(studentId)}`,
        { method: 'DELETE' }
      );
      const body = await parseApiJson<{ error?: string }>(res);
      if (!res.ok) throw new Error(body.error || 'Failed to delete entry.');
      setData((prev) =>
        prev ? { ...prev, students: prev.students.filter((s) => s.id !== studentId) } : prev
      );
      if (editingId === studentId) cancelEditing();
      setConfirmDeleteId(null);
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Could not remove entry.',
      });
    }
  };

  const exportTeacherCsv = () => {
    if (!data || data.students.length === 0) return;
    const headers = [
      'Full Name',
      'Class',
      'Roll Number',
      'Father Name',
      'Mother Name',
      'DOB',
      'Blood Group',
      'Phone',
      'Address',
      'Submitted By',
    ];
    const esc = (v: string) => `"${(v || '').replace(/"/g, '""')}"`;
    const rows = data.students.map((s) =>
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
        s.submittedBy,
      ]
        .map(esc)
        .join(',')
    );
    const blob = new Blob([[headers.join(','), ...rows].join('\n')], {
      type: 'text/csv;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${data.schoolName.replace(/[^a-zA-Z0-9]+/g, '_')}_Students.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const exportTeacherJson = () => {
    if (!data || data.students.length === 0) return;
    const blob = new Blob(
      [
        JSON.stringify(
          {
            schoolName: data.schoolName,
            batchName: data.batchName,
            academicYear: data.academicYear,
            exportedAt: new Date().toISOString(),
            students: data.students,
          },
          null,
          2
        ),
      ],
      { type: 'application/json' }
    );
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${data.schoolName.replace(/[^a-zA-Z0-9]+/g, '_')}_students.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center p-6">
        <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
          <div className="h-5 w-48 bg-slate-200 rounded animate-pulse" />
          <div className="h-3 w-64 bg-slate-100 rounded animate-pulse" />
          <div className="h-10 w-full bg-slate-100 rounded animate-pulse" />
          <div className="h-10 w-full bg-slate-100 rounded animate-pulse" />
        </div>
      </div>
    );
  }

  if (loadError || !data) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center p-6">
        <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl p-8 text-center space-y-4 shadow-xs">
          <AlertCircle className="w-8 h-8 text-slate-400 mx-auto" />
          <h1 className="text-lg font-semibold text-slate-900 font-display">
            Intake Link Unavailable
          </h1>
          <p className="text-sm text-slate-600 leading-relaxed">
            {loadError || 'This school data collection link could not be found.'}{' '}
            Please ask your studio coordinator for the latest link if the batch was updated or the
            server restarted.
          </p>
          <div className="pt-2 flex flex-wrap items-center justify-center gap-2">
            <button
              type="button"
              onClick={fetchPortalData}
              className="h-9 px-4 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Retry Link
            </button>
            <button
              type="button"
              onClick={() => setSupportOpen(true)}
              className="h-9 px-4 rounded-lg border border-blue-200 bg-blue-50 hover:bg-blue-100 text-blue-800 text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <Headphones className="w-3.5 h-3.5" />
              Support ({SUPPORT_PHONE})
            </button>
          </div>
        </div>
        {supportOpen && (
          <SupportModal
            source="teacher_portal"
            schoolName="Unavailable Portal Link"
            shareToken={shareToken}
            onClose={() => setSupportOpen(false)}
          />
        )}
      </div>
    );
  }

  return (
    <div
      dir={lang === 'ar' ? 'rtl' : 'ltr'}
      className="min-h-screen bg-[#F8FAFC] text-slate-900 flex flex-col"
    >
      {previewBannerOnClose && (
        <div className="bg-slate-900 text-white px-4 py-2.5 flex items-center justify-between text-xs">
          <span>
            Teacher Portal Preview · Showing strictly what teachers see on their shared link
          </span>
          <button
            type="button"
            onClick={previewBannerOnClose}
            className="px-3 py-1 rounded-md bg-white text-slate-900 font-semibold hover:bg-slate-100 transition-colors whitespace-nowrap"
          >
            Close Preview
          </button>
        </div>
      )}

      {/* Clean Single-Purpose School Portal Header */}
      <header className="bg-white border-b border-slate-200">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-4 flex flex-wrap items-center justify-between gap-4">
          <div className="min-w-0">
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 font-display truncate">
              {data.schoolName}
            </h1>
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 mt-1">
              <span>{data.batchName}</span>
              <span aria-hidden="true">·</span>
              <span>{data.academicYear}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums font-semibold text-blue-700">
                {data.students.length} {t.submittedLabel}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="h-9 px-2.5 rounded-lg border border-slate-200 bg-slate-50 flex items-center gap-1.5">
              <Globe className="w-3.5 h-3.5 text-slate-500" />
              <select
                aria-label="Portal Language"
                value={lang}
                onChange={(e) => setLang(e.target.value as SupportedLanguage)}
                className="bg-transparent text-xs text-slate-800 focus:outline-none cursor-pointer"
              >
                {LANGUAGE_OPTIONS.map((opt) => (
                  <option key={opt.code} value={opt.code}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
            <button
              type="button"
              onClick={() => setSupportOpen(true)}
              className="h-9 px-3.5 rounded-lg border border-blue-200 bg-blue-50 text-xs font-semibold text-blue-700 hover:bg-blue-100 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Headphones className="w-3.5 h-3.5" />
              Support
            </button>
            <button
              type="button"
              onClick={fetchPortalData}
              className="h-9 px-3.5 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              {t.refresh}
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Teacher Data Entry / Edit Form */}
        <section className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 shadow-xs">
          <div className="flex items-start justify-between gap-3 mb-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900 font-display">
                {editingId ? t.editStudent : t.addStudent}
              </h2>
              <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                {data.teacherInstructions}
              </p>
            </div>
            {editingId && (
              <button
                type="button"
                onClick={cancelEditing}
                className="text-xs font-medium text-slate-500 hover:text-slate-900 inline-flex items-center gap-1 shrink-0"
              >
                <X className="w-3.5 h-3.5" />
                {t.cancel}
              </button>
            )}
          </div>

          {data.formPaused && (
            <div className="mb-4 p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900">
              Submissions for this batch are currently paused by the production studio. You can
              view the roster, but new entries and edits are disabled.
            </div>
          )}

          {feedback && (
            <div
              className={`mb-4 p-3 rounded-lg border text-xs flex items-start gap-2 ${
                feedback.type === 'success'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : 'bg-red-50 border-red-200 text-red-800'
              }`}
            >
              {feedback.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-700" />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-700" />
              )}
              <span>{feedback.text}</span>
            </div>
          )}

          {/* Voice Dictation Strip */}
          {!data.formPaused && (
            <div className="mb-4 p-3 rounded-xl border border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0 flex-1">
                <div className="text-[11px] font-medium text-slate-700">
                  {listening
                    ? t.voiceListening
                    : 'Speak details (e.g. "Name Aarav Class 10-A Roll 42")'}
                </div>
                {voiceTranscript && (
                  <div className="text-[11px] text-slate-500 truncate mt-0.5">
                    &ldquo;{voiceTranscript}&rdquo;
                  </div>
                )}
              </div>
              <button
                type="button"
                onClick={toggleVoiceInput}
                className={`h-8 px-3 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
                  listening
                    ? 'bg-red-600 text-white'
                    : 'border border-blue-200 bg-blue-50 text-blue-800 hover:bg-blue-100'
                }`}
              >
                {listening ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
                {t.voiceBtn}
              </button>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-3.5">
            {/* Portrait Photo Upload & Camera */}
            <div className="flex items-center gap-4 pb-3.5 border-b border-slate-100">
              <div className="w-16 h-20 rounded-xl bg-slate-100 border border-slate-200 overflow-hidden flex items-center justify-center shrink-0">
                {form.photoUrl ? (
                  <img
                    src={form.photoUrl}
                    alt="Student preview"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <span className="text-[10px] text-slate-400 text-center px-1">No Photo</span>
                )}
              </div>
              <div className="flex-1 min-w-0 space-y-2">
                <div className="text-xs font-medium text-slate-800">
                  {t.photoTitle}{' '}
                  {data.formFields.requirePhoto ? (
                    <span className="text-red-600">*</span>
                  ) : (
                    <span className="text-slate-400 font-normal">(Optional)</span>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <label className="cursor-pointer h-8 px-2.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-medium text-slate-700 inline-flex items-center gap-1.5">
                    <Upload className="w-3.5 h-3.5" />
                    {t.uploadPhoto}
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      disabled={data.formPaused}
                      onChange={handlePhotoUpload}
                      className="hidden"
                    />
                  </label>
                  <button
                    type="button"
                    disabled={data.formPaused}
                    onClick={openCamera}
                    className="h-8 px-2.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-medium text-slate-700 inline-flex items-center gap-1.5 disabled:opacity-40"
                  >
                    <Camera className="w-3.5 h-3.5" />
                    {t.takePhoto}
                  </button>
                  {form.photoUrl && (
                    <button
                      type="button"
                      onClick={() => setForm((prev) => ({ ...prev, photoUrl: '' }))}
                      className="text-xs text-slate-500 hover:text-red-600"
                    >
                      {t.remove}
                    </button>
                  )}
                </div>
                {cameraError && <p className="text-[11px] text-amber-700">{cameraError}</p>}
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {t.fullName} <span className="text-red-600">*</span>
              </label>
              <input
                type="text"
                required
                disabled={data.formPaused}
                maxLength={100}
                placeholder="e.g. Aarav Malhotra"
                value={form.fullName}
                onChange={(e) => setForm((prev) => ({ ...prev, fullName: e.target.value }))}
                className="w-full h-10 px-3 rounded-lg border border-slate-200 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {t.className} <span className="text-red-600">*</span>
                </label>
                <input
                  type="text"
                  required
                  disabled={data.formPaused}
                  maxLength={60}
                  placeholder="e.g. Grade 10 - A"
                  value={form.className}
                  onChange={(e) => setForm((prev) => ({ ...prev, className: e.target.value }))}
                  className="w-full h-10 px-3 rounded-lg border border-slate-200 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {t.rollNumber} <span className="text-red-600">*</span>
                </label>
                <input
                  type="text"
                  required
                  disabled={data.formPaused}
                  maxLength={40}
                  placeholder="e.g. 2026-1042"
                  value={form.rollNumber}
                  onChange={(e) => setForm((prev) => ({ ...prev, rollNumber: e.target.value }))}
                  className="w-full h-10 px-3 rounded-lg border border-slate-200 bg-white text-sm font-mono text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                />
              </div>
            </div>

            {data.formFields.showFamilyNames && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {t.fatherName}
                  </label>
                  <input
                    type="text"
                    disabled={data.formPaused}
                    maxLength={80}
                    placeholder="Father's full name"
                    value={form.fatherName}
                    onChange={(e) => setForm((prev) => ({ ...prev, fatherName: e.target.value }))}
                    className="w-full h-10 px-3 rounded-lg border border-slate-200 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {t.motherName}
                  </label>
                  <input
                    type="text"
                    disabled={data.formPaused}
                    maxLength={80}
                    placeholder="Mother's full name"
                    value={form.motherName}
                    onChange={(e) => setForm((prev) => ({ ...prev, motherName: e.target.value }))}
                    className="w-full h-10 px-3 rounded-lg border border-slate-200 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                  />
                </div>
              </div>
            )}

            {(data.formFields.showDob || data.formFields.showBloodGroup) && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {data.formFields.showDob && (
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      {t.dob}
                    </label>
                    <input
                      type="date"
                      disabled={data.formPaused}
                      value={form.dob}
                      onChange={(e) => setForm((prev) => ({ ...prev, dob: e.target.value }))}
                      className="w-full h-10 px-3 rounded-lg border border-slate-200 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                    />
                  </div>
                )}
                {data.formFields.showBloodGroup && (
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      {t.bloodGroup}
                    </label>
                    <select
                      disabled={data.formPaused}
                      value={form.bloodGroup}
                      onChange={(e) => setForm((prev) => ({ ...prev, bloodGroup: e.target.value }))}
                      className="w-full h-10 px-3 rounded-lg border border-slate-200 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                    >
                      <option value="">Select</option>
                      {BLOOD_GROUPS.map((bg) => (
                        <option key={bg} value={bg}>
                          {bg}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>
            )}

            {data.formFields.showPhone && (
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {t.phone}
                </label>
                <input
                  type="tel"
                  disabled={data.formPaused}
                  maxLength={36}
                  placeholder="e.g. +1 (555) 234-5678"
                  value={form.phone}
                  onChange={(e) => setForm((prev) => ({ ...prev, phone: e.target.value }))}
                  className="w-full h-10 px-3 rounded-lg border border-slate-200 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                />
              </div>
            )}

            {data.formFields.showAddress && (
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {t.address}
                </label>
                <input
                  type="text"
                  disabled={data.formPaused}
                  maxLength={180}
                  placeholder="Street, City"
                  value={form.address}
                  onChange={(e) => setForm((prev) => ({ ...prev, address: e.target.value }))}
                  className="w-full h-10 px-3 rounded-lg border border-slate-200 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {t.submittedBy}
              </label>
              <input
                type="text"
                disabled={data.formPaused}
                maxLength={80}
                placeholder="Your name"
                value={form.submittedBy}
                onChange={(e) => setForm((prev) => ({ ...prev, submittedBy: e.target.value }))}
                className="w-full h-9 px-3 rounded-lg border border-slate-200 bg-white text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
              />
            </div>

            <div className="pt-2 flex items-center gap-2">
              <button
                type="submit"
                disabled={submitting || data.formPaused}
                className="flex-1 h-10 px-4 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
              >
                <UserPlus className="w-4 h-4" />
                {submitting ? '...' : editingId ? t.saveChangesBtn : t.submitBtn}
              </button>
              {editingId && (
                <button
                  type="button"
                  onClick={cancelEditing}
                  className="h-10 px-4 rounded-lg border border-slate-200 bg-white text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  {t.cancel}
                </button>
              )}
            </div>
          </form>
        </section>

        {/* Right: Submitted Students Roster */}
        <section className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-xs">
          <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base font-semibold text-slate-900 font-display">
                  {t.rosterTitle}
                </h2>
                <span className="text-xs font-mono tabular-nums font-semibold text-blue-700">
                  ({data.students.length})
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-0.5">{t.rosterSubtitle}</p>
            </div>
            <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
              <div className="relative flex-1 sm:w-52">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder={t.searchPlaceholder}
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full h-9 pl-8 pr-3 rounded-lg border border-slate-200 bg-white text-xs text-slate-900 focus:outline-none focus:border-blue-600"
                />
              </div>
              {data.students.length > 0 && (
                <>
                  <button
                    type="button"
                    onClick={exportTeacherCsv}
                    className="h-9 px-2.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs text-slate-700 inline-flex items-center gap-1 whitespace-nowrap"
                  >
                    <FileDown className="w-3.5 h-3.5" />
                    {t.exportCsv}
                  </button>
                  <button
                    type="button"
                    onClick={exportTeacherJson}
                    className="h-9 px-2.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs text-slate-600 hover:text-slate-900 whitespace-nowrap"
                  >
                    {t.exportJson}
                  </button>
                </>
              )}
            </div>
          </div>

          {filteredStudents.length === 0 ? (
            <div className="p-10 text-center space-y-1.5">
              <p className="text-sm font-medium text-slate-700">{t.noStudents}</p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100 max-h-[700px] overflow-y-auto">
              {filteredStudents.map((student) => {
                const isBeingEdited = editingId === student.id;
                return (
                  <div
                    key={student.id}
                    className={`px-5 py-3.5 flex items-center justify-between gap-4 transition-colors ${
                      isBeingEdited ? 'bg-blue-50/60' : 'hover:bg-slate-50/80'
                    }`}
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
                      <div className="w-10 h-12 rounded-lg bg-slate-100 border border-slate-200 overflow-hidden flex items-center justify-center shrink-0">
                        {student.photoUrl ? (
                          <img
                            src={student.photoUrl}
                            alt={student.fullName}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <span className="text-xs font-semibold text-slate-500">
                            {student.fullName
                              .split(' ')
                              .slice(0, 2)
                              .map((w) => w[0])
                              .join('')
                              .toUpperCase()}
                          </span>
                        )}
                      </div>
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-slate-900 truncate">
                          {student.fullName}
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500 mt-0.5">
                          <span>{student.className}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums text-slate-700">
                            {student.rollNumber}
                          </span>
                          {student.fatherName && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="truncate max-w-[140px]">{student.fatherName}</span>
                            </>
                          )}
                          {student.bloodGroup && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>{student.bloodGroup}</span>
                            </>
                          )}
                        </div>
                        {(student.phone || student.submittedBy) && (
                          <div className="text-[11px] text-slate-400 mt-0.5 truncate">
                            {student.phone ? student.phone : ''}
                            {student.phone && student.submittedBy ? ' · ' : ''}
                            {student.submittedBy ? `By ${student.submittedBy}` : ''}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        disabled={data.formPaused}
                        onClick={() => startEditing(student)}
                        className="h-8 px-3 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 inline-flex items-center gap-1.5 disabled:opacity-40 whitespace-nowrap"
                      >
                        <Pencil className="w-3 h-3" />
                        {t.editBtn}
                      </button>

                      {confirmDeleteId === student.id ? (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleDelete(student.id)}
                            className="h-8 px-2.5 rounded-lg bg-red-600 text-white text-xs font-medium hover:bg-red-700"
                          >
                            Yes
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="h-8 px-2 rounded-lg border border-slate-200 text-xs text-slate-600"
                          >
                            No
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          disabled={data.formPaused}
                          onClick={() => setConfirmDeleteId(student.id)}
                          title="Delete entry"
                          className="h-8 w-8 rounded-lg border border-slate-200 text-slate-400 hover:text-red-600 hover:border-red-200 inline-flex items-center justify-center disabled:opacity-40"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </main>

      <footer className="bg-white border-t border-slate-200 py-3 px-6 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
        <span>
          © {new Date().getFullYear()} {data.schoolName} · Official Student Intake Portal · Powered
          by CardCraft Studio · All Rights Reserved
        </span>
        <div className="flex items-center gap-3">
          <span>
            Support Helpline:{' '}
            <a
              href={`tel:${SUPPORT_PHONE}`}
              className="font-mono font-semibold text-slate-800 hover:text-blue-700"
            >
              {SUPPORT_PHONE}
            </a>
          </span>
          <button
            type="button"
            onClick={() => setSupportOpen(true)}
            className="text-blue-700 hover:underline font-medium"
          >
            Contact Support
          </button>
        </div>
      </footer>

      {supportOpen && (
        <SupportModal
          source="teacher_portal"
          schoolName={data.schoolName}
          shareToken={shareToken}
          onClose={() => setSupportOpen(false)}
        />
      )}

      {/* Live Camera Capture Modal */}
      {cameraOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-md overflow-hidden shadow-2xl">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900 font-display">
                Capture Student Portrait
              </h3>
              <button
                type="button"
                onClick={closeCamera}
                className="w-8 h-8 rounded-lg text-slate-400 hover:text-slate-700 flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-4">
              <div className="aspect-[6/7] w-full max-w-[280px] mx-auto rounded-xl overflow-hidden bg-slate-900 border border-slate-200">
                <video
                  ref={videoRef}
                  autoPlay
                  playsInline
                  muted
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="flex items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={closeCamera}
                  className="h-9 px-4 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700"
                >
                  {t.cancel}
                </button>
                <button
                  type="button"
                  onClick={captureCameraSnapshot}
                  className="h-9 px-5 rounded-lg bg-slate-900 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <Camera className="w-3.5 h-3.5" />
                  Capture Photo
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
