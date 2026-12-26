export interface CompletenessItem {
  key: string;
  label: string;
  completed: boolean;
  statusText: string;
  href: string;
}

export interface ProfileCompletenessResult {
  items: CompletenessItem[];
  completedCount: number;
  totalCount: number;
  percentage: number;
  isComplete: boolean;
}

export function evaluateProfileCompleteness(params: {
  fullName: string;
  phone: string;
  kkNumber: string;
  documents: Array<{ doc_type: string; verification_status: string }>;
  avatarUrl?: string | null;
  avatarStatus?: string | null;
}): ProfileCompletenessResult {
  const cleanName = (params.fullName ?? '').trim();
  const hasRealName = cleanName.length >= 2 && !cleanName.startsWith('Kepala Keluarga ');
  const phoneDigits = (params.phone ?? '').replace(/\D/g, '');
  const hasPhone = phoneDigits.length >= 9;
  const kkDigits = (params.kkNumber ?? '').replace(/\D/g, '');
  const hasKkNumber = kkDigits.length === 16;

  const docByType = new Map(params.documents.map((d) => [d.doc_type, d]));

  function docStatus(type: 'ktp' | 'kk' | 'photo'): { completed: boolean; statusText: string } {
    const doc = docByType.get(type);
    if (!doc) return { completed: false, statusText: 'Belum diunggah' };
    if (doc.verification_status === 'rejected') {
      return { completed: false, statusText: 'Perlu unggah ulang' };
    }
    if (doc.verification_status === 'verified') {
      return { completed: true, statusText: 'Terverifikasi' };
    }
    return { completed: true, statusText: 'Sudah diunggah' };
  }

  const ktp = docStatus('ktp');
  const kk = docStatus('kk');
  const photo = docStatus('photo');

  const hasApprovedAvatar = Boolean((params.avatarUrl ?? '').trim());
  const avStatus = (params.avatarStatus ?? 'none').trim();
  let headPhotoCompleted = false;
  let headPhotoStatusText = 'Belum diunggah';

  if (hasApprovedAvatar && avStatus !== 'rejected') {
    headPhotoCompleted = true;
    headPhotoStatusText =
      avStatus === 'pending' ? 'Aktif (pembaruan menunggu Admin)' : 'Disetujui Admin';
  } else if (avStatus === 'pending') {
    headPhotoCompleted = false;
    headPhotoStatusText = 'Menunggu persetujuan Admin';
  } else if (avStatus === 'rejected') {
    headPhotoCompleted = false;
    headPhotoStatusText = 'Ditolak, perlu unggah ulang';
  }

  const items: CompletenessItem[] = [
    {
      key: 'full_name',
      label: 'Nama lengkap Kepala Keluarga',
      completed: hasRealName,
      statusText: hasRealName ? 'Terisi' : 'Belum diisi',
      href: '/profil#prof-name',
    },
    {
      key: 'phone',
      label: 'Nomor HP / WhatsApp aktif',
      completed: hasPhone,
      statusText: hasPhone ? 'Terisi' : 'Belum diisi',
      href: '/profil#prof-phone',
    },
    {
      key: 'kk_number',
      label: 'Nomor Kartu Keluarga (16 angka)',
      completed: hasKkNumber,
      statusText: hasKkNumber ? 'Terisi' : 'Belum diisi',
      href: '/profil#prof-kk',
    },
    {
      key: 'doc_ktp',
      label: 'Foto / scan KTP Kepala Keluarga',
      completed: ktp.completed,
      statusText: ktp.statusText,
      href: '/profil#doc-ktp',
    },
    {
      key: 'doc_kk',
      label: 'Foto / scan Kartu Keluarga (KK)',
      completed: kk.completed,
      statusText: kk.statusText,
      href: '/profil#doc-kk',
    },
    {
      key: 'doc_photo',
      label: 'Foto profil atau foto rumah',
      completed: photo.completed,
      statusText: photo.statusText,
      href: '/profil#doc-photo',
    },
    {
      key: 'head_photo',
      label: 'Foto Kepala Keluarga (disetujui Admin)',
      completed: headPhotoCompleted,
      statusText: headPhotoStatusText,
      href: '/profil#kk-avatar-file',
    },
  ];

  const completedCount = items.filter((i) => i.completed).length;
  const totalCount = items.length;
  const percentage = Math.round((completedCount / totalCount) * 100);

  return {
    items,
    completedCount,
    totalCount,
    percentage,
    isComplete: completedCount === totalCount,
  };
}
