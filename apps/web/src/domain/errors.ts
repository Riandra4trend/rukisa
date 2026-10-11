/** Error codes returned by the upload API. Shared by server and client. */
export type UploadErrorCode =
  | "invalid_request"
  | "event_not_found"
  | "uploads_not_open"
  | "uploads_closed"
  | "quota_exceeded"
  | "empty_file"
  | "file_too_large"
  | "unsupported_type"
  | "upload_not_found"
  | "upload_expired"
  | "object_missing"
  | "object_exists"
  | "size_mismatch"
  | "signature_mismatch"
  | "storage_error";

export type ApiErrorBody = { error: UploadErrorCode };
