import axiosClient from './axiosClient';

export async function getDocumentAuditLogs(documentId) {
  const { data } = await axiosClient.get(`/audit/${documentId}`);
  return data;
}

export async function verifyDocumentAuditChain(documentId) {
  const { data } = await axiosClient.get(`/audit/${documentId}/verify`);
  return data.verification;
}
