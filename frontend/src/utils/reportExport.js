const GOOGLE_IDENTITY_SCRIPT = 'https://accounts.google.com/gsi/client';
let googleIdentityScriptPromise;

const csvCell = (value) => {
  const text = value == null ? '' : String(value);
  const safeText = /^\s*[=+\-@]/.test(text) ? `'${text}` : text;
  return `"${safeText.replace(/"/g, '""')}"`;
};

export function createReportCsv(reportData, startDate, endDate) {
  const rows = [
    [
      'Record Type', 'Start Date', 'End Date', 'Total Sales', 'Total Orders',
      'Total Outstanding Balance', 'Order Number', 'Customer', 'Status',
      'Order Total', 'Order Balance', 'Payment Date', 'Payment Amount',
      'Payment Method', 'Reference'
    ],
    [
      'Summary', startDate, endDate, reportData.total_sales,
      reportData.total_orders_count, reportData.total_balance
    ],
    ...(reportData.orders || []).map((order) => [
      'Order', '', '', '', '', '', order.order_number,
      order.customer_details?.name, order.status, order.total_amount,
      order.balance_amount
    ]),
    ...(reportData.payments || []).map((payment) => [
      'Payment', '', '', '', '', '', '', '', '', '', '',
      payment.created_at, payment.amount, payment.payment_method,
      payment.reference_number
    ])
  ];

  return `\uFEFF${rows.map((row) => row.map(csvCell).join(',')).join('\r\n')}`;
}

export function createReportFilename(startDate, endDate) {
  return `sales-report-${startDate}-to-${endDate}.csv`;
}

export function downloadReportCsv(csv, filename) {
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function prepareGoogleDrive() {
  if (window.google?.accounts?.oauth2) {
    return Promise.resolve();
  }

  if (!googleIdentityScriptPromise) {
    googleIdentityScriptPromise = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = GOOGLE_IDENTITY_SCRIPT;
      script.async = true;
      script.defer = true;
      script.onload = () => {
        if (window.google?.accounts?.oauth2) {
          resolve();
        } else {
          googleIdentityScriptPromise = null;
          reject(new Error('Google sign-in could not be initialized.'));
        }
      };
      script.onerror = () => {
        googleIdentityScriptPromise = null;
        reject(new Error('Google sign-in could not be loaded. Check your connection.'));
      };
      document.head.appendChild(script);
    });
  }

  return googleIdentityScriptPromise;
}

function requestDriveAccessToken(clientId) {
  return new Promise((resolve, reject) => {
    const tokenClient = window.google.accounts.oauth2.initTokenClient({
      client_id: clientId,
      scope: 'https://www.googleapis.com/auth/drive.file',
      callback: (response) => {
        if (response.error) {
          reject(new Error(response.error_description || response.error));
        } else if (response.access_token) {
          resolve(response.access_token);
        } else {
          reject(new Error('Google did not provide Drive access.'));
        }
      },
      error_callback: (error) => {
        reject(new Error(error.message || 'Google authorization was cancelled.'));
      }
    });

    tokenClient.requestAccessToken({ prompt: '' });
  });
}

export async function uploadReportToGoogleDrive(csv, filename, clientId) {
  await prepareGoogleDrive();
  const accessToken = await requestDriveAccessToken(clientId);
  const boundary = `report_upload_${Date.now()}_${Math.random().toString(16).slice(2)}`;
  const body = [
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify({
      name: filename,
      mimeType: 'text/csv'
    })}\r\n`,
    `--${boundary}\r\nContent-Type: text/csv; charset=UTF-8\r\n\r\n${csv}\r\n`,
    `--${boundary}--`
  ].join('');
  const response = await fetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,webViewLink',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': `multipart/related; boundary="${boundary}"`
      },
      body
    }
  );

  if (!response.ok) {
    const error = await response.json();
    throw new Error(error.error?.message || `Google Drive upload failed (${response.status}).`);
  }

  return response.json();
}
