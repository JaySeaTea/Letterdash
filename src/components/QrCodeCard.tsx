import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Check, Copy, Share2 } from 'lucide-react';

interface QrCodeCardProps {
  roomCode: string;
}

export function QrCodeCard({ roomCode }: QrCodeCardProps) {
  const [svgMarkup, setSvgMarkup] = useState<string>('');
  const [copied, setCopied] = useState(false);

  const joinUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/?room=${encodeURIComponent(roomCode)}`
      : `/?room=${encodeURIComponent(roomCode)}`;

  useEffect(() => {
    let active = true;
    QRCode.toDataURL(joinUrl, {
      errorCorrectionLevel: 'M',
      margin: 2,
      width: 280,
      color: {
        dark: '#18181B',
        light: '#FFFFFF',
      },
    })
      .then((dataUrl) => {
        if (active) setSvgMarkup(dataUrl);
      })
      .catch(() => {
        if (active) setSvgMarkup('');
      });
    return () => {
      active = false;
    };
  }, [joinUrl]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(joinUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  const handleShare = async () => {
    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        await navigator.share({
          title: `Join Letterdash Room ${roomCode}`,
          text: `Scan or open this link to join our Letterdash game (Code: ${roomCode}).`,
          url: joinUrl,
        });
      } catch {
        // User canceled share dialog
      }
    } else {
      await handleCopy();
    }
  };

  return (
    <div className="bg-white dark:bg-[#1A1D24] border border-[#E4E0D8] dark:border-[#2E3340] rounded-2xl p-6 flex flex-col items-center text-center">
      <p className="text-sm text-[#57534E] dark:text-[#A1A6B3] font-medium">
        Scan to join on any phone
      </p>

      {/* Keep QR code quiet zone white in dark mode so phone cameras always scan reliably */}
      <div className="mt-4 w-52 h-52 sm:w-56 sm:h-56 bg-white border border-[#E4E0D8] dark:border-[#2E3340] rounded-xl p-2 flex items-center justify-center">
        {svgMarkup ? (
          <img
            src={svgMarkup}
            alt={`QR code to join room ${roomCode}`}
            className="w-full h-full object-contain rounded-lg"
          />
        ) : (
          <span className="text-sm text-[#57534E]">Generating QR…</span>
        )}
      </div>

      <div className="mt-5">
        <p className="text-xs text-[#57534E] dark:text-[#A1A6B3] font-medium">Room Code</p>
        <p
          data-testid="room-code"
          className="font-mono-tabular text-4xl font-bold tracking-[0.18em] text-[#18181B] dark:text-[#F4F4F6] mt-1 pl-[0.18em]"
        >
          {roomCode}
        </p>
      </div>

      <div className="mt-5 w-full flex flex-wrap items-center justify-center gap-2.5">
        <button
          type="button"
          onClick={handleCopy}
          className="min-h-[44px] px-4 py-2 rounded-xl border border-[#E4E0D8] dark:border-[#2E3340] bg-[#F7F5F0] dark:bg-[#232730] hover:bg-[#EFECE6] dark:hover:bg-[#2B303B] text-sm font-semibold text-[#18181B] dark:text-[#F4F4F6] inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0"
        >
          {copied ? (
            <>
              <Check className="w-4 h-4 text-[#047857] dark:text-[#34D399]" aria-hidden="true" />
              <span>Link Copied</span>
            </>
          ) : (
            <>
              <Copy className="w-4 h-4" aria-hidden="true" />
              <span>Copy Link</span>
            </>
          )}
        </button>

        {typeof navigator !== 'undefined' && typeof navigator.share === 'function' && (
          <button
            type="button"
            onClick={handleShare}
            className="min-h-[44px] px-4 py-2 rounded-xl border border-[#E4E0D8] dark:border-[#2E3340] bg-white dark:bg-[#232730] hover:bg-[#F7F5F0] dark:hover:bg-[#2B303B] text-sm font-semibold text-[#18181B] dark:text-[#F4F4F6] inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0"
          >
            <Share2 className="w-4 h-4" aria-hidden="true" />
            <span>Share</span>
          </button>
        )}
      </div>
    </div>
  );
}
