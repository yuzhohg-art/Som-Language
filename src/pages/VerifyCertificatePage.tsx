import { useEffect, useState } from 'react';
import { CheckCircle2, Download, Search, ShieldAlert, XCircle } from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { Certificate } from '../types';
import { verifyCertificateById } from '../lib/db';
import { downloadCertificatePdf, generateCertificateQrDataUrl } from '../lib/certificatePdf';

export function VerifyCertificatePage() {
  const { activeVerifyId, siteSettings, t } = useApp();
  const [queryId, setQueryId] = useState(activeVerifyId || '');
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const [certificate, setCertificate] = useState<Certificate | null>(null);
  const [qrUrl, setQrUrl] = useState<string>('');

  const runVerification = async (idToVerify: string) => {
    const clean = idToVerify.trim();
    if (!clean) return;
    setLoading(true);
    setSearched(true);
    try {
      const cert = await verifyCertificateById(clean);
      setCertificate(cert);
      if (cert) {
        const qr = await generateCertificateQrDataUrl(cert.certificateId);
        setQrUrl(qr);
      } else {
        setQrUrl('');
      }
    } catch {
      setCertificate(null);
      setQrUrl('');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (activeVerifyId) {
      setQueryId(activeVerifyId);
      runVerification(activeVerifyId);
    }
  }, [activeVerifyId]);

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-14 space-y-8">
      <div className="text-center space-y-3">
        <h1 className="font-display text-3xl sm:text-4xl font-bold text-slate-900 dark:text-white">
          {t('verify.title')}
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-400 max-w-xl mx-auto">
          {t('verify.subtitle')}
        </p>
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          runVerification(queryId);
        }}
        className="flex flex-col sm:flex-row gap-3"
      >
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute start-4 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={queryId}
            onChange={(e) => setQueryId(e.target.value)}
            placeholder={t('verify.placeholder')}
            className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl ps-11 pe-4 py-3 text-sm font-mono text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500"
          />
        </div>
        <button
          type="submit"
          disabled={loading || !queryId.trim()}
          style={{ backgroundColor: siteSettings.accentColor || '#0284c7' }}
          className="px-6 py-3 rounded-xl text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50 whitespace-nowrap shrink-0"
        >
          {loading ? t('common.loading') : t('verify.button')}
        </button>
      </form>

      {searched && !loading && (
        <div>
          {!certificate ? (
            <div className="bg-white dark:bg-slate-900 border border-rose-200 dark:border-rose-900 rounded-2xl p-8 text-center space-y-3">
              <XCircle className="w-10 h-10 text-rose-600 mx-auto" />
              <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
                Certificate Not Found
              </h2>
              <p className="text-sm text-slate-600 dark:text-slate-400">
                No verified certificate matched ID <span className="font-mono">{queryId}</span>. Please double-check the characters and try again.
              </p>
            </div>
          ) : certificate.revoked ? (
            <div className="bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-800 rounded-2xl p-8 text-center space-y-3">
              <ShieldAlert className="w-10 h-10 text-amber-600 mx-auto" />
              <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
                Certificate Revoked
              </h2>
              <p className="text-sm text-slate-600 dark:text-slate-400">
                Certificate <span className="font-mono">{certificate.certificateId}</span> was revoked by the administrator and is no longer valid.
              </p>
            </div>
          ) : (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-8 space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-slate-200 dark:border-slate-800">
                <div className="flex items-center gap-2.5 text-emerald-700 dark:text-emerald-400">
                  <CheckCircle2 className="w-6 h-6" />
                  <span className="text-sm font-semibold">Authentic & Verified Certificate</span>
                </div>
                <span className="font-mono text-xs text-slate-500 dark:text-slate-400">
                  ID: {certificate.certificateId}
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-center">
                <div className="md:col-span-8 space-y-4">
                  <div>
                    <p className="text-xs text-slate-500 dark:text-slate-400">Recipient</p>
                    <p className="font-display text-2xl font-bold text-slate-900 dark:text-white">
                      {certificate.studentName}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-500 dark:text-slate-400">Completed Course</p>
                    <p className="text-lg font-semibold text-sky-600 dark:text-sky-400">
                      {certificate.courseTitle}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-6 text-xs text-slate-600 dark:text-slate-300 pt-1">
                    <div>
                      <span className="text-slate-400 block">Completion Date</span>
                      <span className="font-mono tabular-nums font-medium">{certificate.completionDate}</span>
                    </div>
                    {certificate.instructorName && (
                      <div>
                        <span className="text-slate-400 block">Instructor</span>
                        <span className="font-medium">{certificate.instructorName}</span>
                      </div>
                    )}
                    <div>
                      <span className="text-slate-400 block">Issuing Platform</span>
                      <span className="font-medium">{siteSettings.siteName}</span>
                    </div>
                  </div>
                </div>

                <div className="md:col-span-4 flex flex-col items-center gap-3">
                  {qrUrl && (
                    <img
                      src={qrUrl}
                      alt={`QR verification for ${certificate.certificateId}`}
                      className="w-32 h-32 rounded-lg border border-slate-200 p-1 bg-white"
                    />
                  )}
                  <button
                    onClick={() => downloadCertificatePdf(certificate, siteSettings.siteName)}
                    className="w-full py-2.5 px-4 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-semibold hover:opacity-90 flex items-center justify-center gap-2"
                  >
                    <Download className="w-4 h-4" />
                    <span>Download PDF</span>
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
