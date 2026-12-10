import axiosClient from './axiosClient';

export async function createShare({ documentId, recipientEmail, permission }) {
  const { data } = await axiosClient.post('/shares', {
    documentId,
    recipientEmail,
    permission,
  });
  return data.share;
}

export async function listDocumentShares(documentId) {
  const { data } = await axiosClient.get(`/shares/document/${documentId}`);
  return data.shares || [];
}

export async function revokeShare(shareId) {
  const { data } = await axiosClient.delete(`/shares/${shareId}`);
  return data;
}
