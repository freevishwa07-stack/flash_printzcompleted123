import { useState, type ChangeEvent } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  ExternalLink,
  MessageCircle,
  QrCode,
  RefreshCw,
  Upload,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useStore } from '../../context/StoreContext';
import { compressImageForUpload } from '../../lib/imageCompression';
import { formatINR } from '../../lib/pricing';
import { sanitizeFilename, uploadStorageFile } from '../../lib/supabase';

interface UpiPaymentProps {
  amount: number;
  upiIntentUrl: string;
  qrImagePath: string;
  orderNumber?: string;
  upiTransactionId: string;
  onUpiTransactionIdChange: (value: string) => void;
  paymentProofUrl: string;
  onPaymentProofUrlChange: (url: string) => void;
  onCheckVerification?: () => Promise<void>;
  verificationStatusMessage?: string;
  checkingVerification?: boolean;
}

export default function UpiPayment({
  amount,
  upiIntentUrl,
  qrImagePath,
  orderNumber,
  upiTransactionId,
  onUpiTransactionIdChange,
  paymentProofUrl,
  onPaymentProofUrlChange,
  onCheckVerification,
  verificationStatusMessage,
  checkingVerification = false,
}: UpiPaymentProps) {
  const { user } = useAuth();
  const { showToast } = useStore();
  const [copied, setCopied] = useState(false);
  const [qrError, setQrError] = useState(false);
  const [uploadingProof, setUploadingProof] = useState(false);

  const upiIdMatch = upiIntentUrl.match(/[?&]pa=([^&]+)/);
  const merchantUpiId = upiIdMatch ? decodeURIComponent(upiIdMatch[1]) : 'flashprintz@upi';

  const handleCopyUpi = async () => {
    try {
      await navigator.clipboard.writeText(merchantUpiId);
      setCopied(true);
      showToast('UPI ID copied to clipboard.', 'info');
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      showToast('Copy failed. Please copy the UPI ID manually.', 'error');
    }
  };

  const handleProofUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !user) return;

    setUploadingProof(true);
    try {
      const compressed = await compressImageForUpload(file, 1200, 0.82);
      const cleanName = sanitizeFilename(file.name.replace(/\.[^.]+$/, ''));
      const objectPath = `payment-proofs/${user.id}/${Date.now()}-${cleanName}.${compressed.extension}`;
      const publicUrl = await uploadStorageFile(compressed.blob, objectPath, compressed.contentType);
      onPaymentProofUrlChange(publicUrl);
      showToast('Payment screenshot uploaded.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Upload failed.', 'error');
    } finally {
      setUploadingProof(false);
    }
  };

  const whatsappText = encodeURIComponent(
    `Hi Flash Printz! Payment reference for Order ${orderNumber || 'Pending'}: Amount ${formatINR(
      amount
    )}, UTR: ${upiTransactionId || 'Pending'}`
  );

  return (
    <div className="rounded-3xl bg-white border border-slate-200/80 p-5 sm:p-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-base font-bold text-slate-900">Official UPI QR Payment</h3>
          <p className="text-xs text-slate-500">
            Scan with GPay, PhonePe, Paytm, or BHIM UPI
          </p>
        </div>
        <span className="text-lg font-extrabold text-brand-700 tabular-nums">
          {formatINR(amount)}
        </span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 items-center">
        <div className="flex flex-col items-center justify-center p-4 rounded-2xl bg-slate-50 border border-slate-200">
          {!qrError ? (
            <img
              src={qrImagePath}
              alt="Flash Printz Official UPI QR"
              referrerPolicy="no-referrer"
              onError={() => setQrError(true)}
              className="w-44 h-44 rounded-xl object-contain bg-white p-2 border border-slate-200"
            />
          ) : (
            <div className="w-44 h-44 rounded-xl bg-white border border-slate-200 flex flex-col items-center justify-center text-slate-500 p-4 text-center">
              <QrCode className="w-12 h-12 text-slate-800 mb-2" />
              <span className="text-[11px] font-medium">Use UPI ID or Open UPI App below</span>
            </div>
          )}
          <span className="mt-2.5 text-[11px] font-semibold text-slate-600">
            Flash Printz · Trichy Studio
          </span>
        </div>

        <div className="space-y-3.5">
          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="text-[11px] font-medium text-slate-500">Merchant UPI ID</p>
              <p className="text-sm font-bold text-slate-900 truncate">{merchantUpiId}</p>
            </div>
            <button
              type="button"
              onClick={handleCopyUpi}
              className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 text-xs font-semibold text-slate-700 inline-flex items-center gap-1 shrink-0"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied ? 'Copied' : 'Copy'}</span>
            </button>
          </div>

          <a
            href={upiIntentUrl}
            className="w-full py-2.5 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span>Open UPI App ({formatINR(amount)})</span>
          </a>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              UTR / UPI Reference Number (Optional before placing)
            </label>
            <input
              type="text"
              value={upiTransactionId}
              onChange={(e) => onUpiTransactionIdChange(e.target.value)}
              placeholder="12-digit UTR number e.g. 4319..."
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs text-slate-900 focus:outline-none focus:border-brand-500"
            />
          </div>

          <div className="flex items-center justify-between gap-2">
            <label className="cursor-pointer inline-flex items-center gap-1.5 text-xs font-semibold text-brand-700 hover:text-brand-800">
              <Upload className="w-3.5 h-3.5" />
              <span>{uploadingProof ? 'Uploading...' : 'Attach Payment Screenshot'}</span>
              <input
                type="file"
                accept="image/*"
                disabled={uploadingProof}
                onChange={handleProofUpload}
                className="sr-only"
              />
            </label>
            {paymentProofUrl && (
              <span className="text-[11px] font-semibold text-emerald-700">Screenshot attached</span>
            )}
          </div>
        </div>
      </div>

      <div className="rounded-2xl bg-amber-50 border border-amber-200 p-3.5 flex items-start gap-2.5 text-xs text-amber-900">
        <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
        <div className="space-y-1">
          <p className="font-semibold">Payment Pending Verification</p>
          <p className="text-amber-800 leading-relaxed">
            Orders are created as <strong>payment_pending</strong> with status{' '}
            <strong>unverified</strong> until a live merchant webhook or a Flash Printz
            administrator confirms your UTR transfer.
          </p>
        </div>
      </div>

      {onCheckVerification && (
        <div className="flex flex-col sm:flex-row gap-2.5">
          <button
            type="button"
            disabled={checkingVerification}
            onClick={onCheckVerification}
            className="flex-1 py-2.5 px-4 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold inline-flex items-center justify-center gap-2"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${checkingVerification ? 'animate-spin' : ''}`} />
            <span>
              {checkingVerification ? 'Checking Status...' : 'Check Payment Verification Status'}
            </span>
          </button>

          <a
            href={`https://wa.me/917708750906?text=${whatsappText}`}
            target="_blank"
            rel="noopener noreferrer"
            className="flex-1 py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-2"
          >
            <MessageCircle className="w-3.5 h-3.5" />
            <span>Share Reference on WhatsApp</span>
          </a>
        </div>
      )}

      {verificationStatusMessage && (
        <p className="text-xs font-medium text-slate-600 bg-slate-100 rounded-xl px-3.5 py-2.5">
          {verificationStatusMessage}
        </p>
      )}
    </div>
  );
}
