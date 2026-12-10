import axiosClient from './axiosClient';

export async function listOwnedDocuments() {
  const { data } = await axiosClient.get('/documents/owned');
  return data.documents || [];
}

export async function listSharedDocuments() {
  const { data } = await axiosClient.get('/documents/shared');
  return data.documents || [];
}

export async function uploadDocument(file, onUploadProgress) {
  const formData = new FormData();
  formData.append('file', file);

  const { data } = await axiosClient.post('/documents/upload', formData, {
    onUploadProgress: (progressEvent) => {
      if (!onUploadProgress || !progressEvent.total) return;
      const percent = Math.min(
        100,
        Math.round((progressEvent.loaded * 100) / progressEvent.total)
      );
      onUploadProgress(percent);
    },
  });

  return data.document;
}

export async function fetchDocumentForView(documentId) {
  const response = await axiosClient.get(`/documents/${documentId}/view`, {
    responseType: 'blob',
  });
  return {
    blob: response.data,
    contentType: response.headers['content-type'] || response.data.type,
  };
}

function parseFilenameFromHeader(contentDisposition, fallbackName) {
  if (!contentDisposition) return fallbackName;

  const utf8Match = contentDisposition.match(/filename\*=UTF-8''([^;]+)/i);
  if (utf8Match && utf8Match[1]) {
    try {
      return decodeURIComponent(utf8Match[1]);
    } catch {
      // Fall through to ASCII fallback
    }
  }

  const asciiMatch = contentDisposition.match(/filename="([^"]+)"/i);
  return asciiMatch && asciiMatch[1] ? asciiMatch[1] : fallbackName;
}

export async function downloadDocumentFile(documentId, fallbackName = 'document') {
  const response = await axiosClient.get(`/documents/${documentId}/download`, {
    responseType: 'blob',
  });

  const filename = parseFilenameFromHeader(
    response.headers['content-disposition'],
    fallbackName
  );

  // Ephemeral in-memory object URL revoked immediately after triggering download
  const objectUrl = URL.createObjectURL(response.data);
  try {
    const link = document.createElement('a');
    link.href = objectUrl;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export async function deleteDocument(documentId) {
  const { data } = await axiosClient.delete(`/documents/${documentId}`);
  return data;
}
