/** Lỗi do backend trả về: có body JSON theo `ApiResponse`. */
export const serverError = (
  status: number,
  error_code: string,
  message: string,
  errors?: { field: string; message: string }[]
) => ({ response: { status, data: { success: false, status_code: status, error_code, message, errors } } });

/** Các dạng lỗi khi backend không chạy, theo từng cách chạy Frontend. */
export const OFFLINE_ERRORS: [string, unknown][] = [
  ['lỗi mạng', new Error('Network Error')],
  ['Vite proxy trả 500 body rỗng', { response: { status: 500, data: '' } }],
  ['Nginx trả 502 HTML', { response: { status: 502, data: '<html>502 Bad Gateway</html>' } }],
];

export const NETWORK_ERROR = OFFLINE_ERRORS[0][1];
