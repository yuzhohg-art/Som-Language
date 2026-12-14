import { jsPDF } from 'jspdf';
import QRCode from 'qrcode';
import { Certificate } from '../types';

async function loadImageAsDataUrl(src: string): Promise<string | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = img.naturalWidth;
        canvas.height = img.naturalHeight;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(null);
          return;
        }
        ctx.drawImage(img, 0, 0);
        resolve(canvas.toDataURL('image/jpeg', 0.92));
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

export async function generateCertificateQrDataUrl(certificateId: string): Promise<string> {
  const verifyUrl = `${window.location.origin}/?verify=${encodeURIComponent(certificateId)}`;
  return QRCode.toDataURL(verifyUrl, {
    width: 240,
    margin: 1,
    color: {
      dark: '#0f172a',
      light: '#ffffff',
    },
  });
}

export async function downloadCertificatePdf(cert: Certificate, siteName = 'SOM LANGUAGE'): Promise<void> {
  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4',
  });

  const width = doc.internal.pageSize.getWidth();
  const height = doc.internal.pageSize.getHeight();

  // Ivory archival background
  doc.setFillColor(252, 251, 247);
  doc.rect(0, 0, width, height, 'F');

  // Outer navy border & inner antique gold hairline
  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(1.4);
  doc.rect(10, 10, width - 20, height - 20);

  doc.setDrawColor(180, 145, 72);
  doc.setLineWidth(0.5);
  doc.rect(13.5, 13.5, width - 27, height - 27);

  // Header Brand
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(2, 132, 199);
  doc.text(siteName.toUpperCase(), width / 2, 30, { align: 'center' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(100, 116, 139);
  doc.text('GLOBAL FREE ONLINE LEARNING PLATFORM', width / 2, 36, { align: 'center' });

  // Title
  doc.setFont('times', 'bold');
  doc.setFontSize(30);
  doc.setTextColor(15, 23, 42);
  doc.text('Certificate of Completion', width / 2, 56, { align: 'center' });

  // Subtitle
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(11);
  doc.setTextColor(71, 85, 105);
  doc.text('This is to officially certify that', width / 2, 70, { align: 'center' });

  // Student Name
  doc.setFont('times', 'bold');
  doc.setFontSize(26);
  doc.setTextColor(15, 23, 42);
  doc.text(cert.studentName, width / 2, 86, { align: 'center' });

  // Divider line under name
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.4);
  doc.line(width / 2 - 65, 91, width / 2 + 65, 91);

  // Completion body
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(11);
  doc.setTextColor(71, 85, 105);
  doc.text('has successfully completed all lessons and assessment requirements for the free course', width / 2, 103, {
    align: 'center',
  });

  // Course Title
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(19);
  doc.setTextColor(2, 132, 199);
  const splitCourseTitle = doc.splitTextToSize(cert.courseTitle, 210);
  doc.text(splitCourseTitle, width / 2, 116, { align: 'center' });

  // Seal image on bottom-left
  const sealDataUrl = await loadImageAsDataUrl('/src/assets/images/certificate_seal_1797249997487.jpg');
  if (sealDataUrl) {
    doc.addImage(sealDataUrl, 'JPEG', 26, 140, 32, 32);
  }

  // Details & Instructor
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(71, 85, 105);
  doc.text(`Completed on: ${cert.completionDate}`, 68, 152);
  if (cert.instructorName) {
    doc.text(`Instructor: ${cert.instructorName}`, 68, 159);
  }
  doc.setFont('courier', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(15, 23, 42);
  doc.text(`Certificate ID: ${cert.certificateId}`, 68, 167);

  // Verification QR Code on bottom-right
  const qrDataUrl = await generateCertificateQrDataUrl(cert.certificateId);
  doc.addImage(qrDataUrl, 'PNG', width - 58, 138, 32, 32);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  doc.text('Scan to verify online', width - 42, 174, { align: 'center' });

  // Footer note
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(100, 116, 139);
  doc.text(
    `Issued free of charge by ${siteName} · Verify at ${window.location.origin}/?verify=${cert.certificateId}`,
    width / 2,
    187,
    { align: 'center' }
  );

  doc.save(`${siteName.replace(/\s+/g, '_')}_Certificate_${cert.certificateId}.pdf`);
}
