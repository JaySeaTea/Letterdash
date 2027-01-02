import { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { AlertCircle, Check, Copy, Share2 } from 'lucide-react';
import { HUB_ICON_PATH } from '../hub/types';
import { triggerHaptic } from '../utils/haptics';

interface QrCodeCardProps {
  roomCode: string;
  iconSrc?: string;
}

function fallbackCopyText(text: string): boolean {
  if (typeof document === 'undefined') return false;
  let textarea: HTMLTextAreaElement | null = null;
  try {
    textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.top = '-9999px';
    textarea.style.left = '-9999px';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    textarea.setSelectionRange(0, text.length);
    return document.execCommand('copy');
  } catch {
    return false;
  } finally {
    if (textarea && textarea.parentNode) {
      textarea.parentNode.removeChild(textarea);
    }
  }
}

export function QrCodeCard({ roomCode, iconSrc = HUB_ICON_PATH }: QrCodeCardProps) {
  const [svgMarkup, setSvgMarkup] = useState<string>('');
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState(false);
  const copyTimerRef = useRef<number | null>(null);

  const joinUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/?room=${encodeURIComponent(roomCode)}`
      : `/?room=${encodeURIComponent(roomCode)}`;

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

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

  const markCopied = () => {
    setCopyError(false);
    setCopied(true);
    triggerHaptic('light');
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
    }
    copyTimerRef.current = window.setTimeout(() => {
      setCopied(false);
      copyTimerRef.current = null;
    }, 2000);
  };

  const handleCopy = async () => {
    let didCopy = false;
    if (
      typeof navigator !== 'undefined' &&
      navigator.clipboard &&
      typeof navigator.clipboard.writeText === 'function'
    ) {
      try {
        await navigator.clipboard.writeText(joinUrl);
        didCopy = true;
      } catch {
        didCopy = false;
      }
    }

    if (!didCopy) {
      didCopy = fallbackCopyText(joinUrl);
    }

    if (didCopy) {
      markCopied();
    } else {
      setCopied(false);
      setCopyError(true);
    }
  };

  const handleShare = async () => {
    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        await navigator.share({
          title: `Join Game Room ${roomCode}`,
          text: `Scan or open this link to join our game room on games.tnjunction.net (Code: ${roomCode}).`,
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
      <div className="inline-flex items-center gap-2.5">
        <img
          src={iconSrc}
          alt=""
          aria-hidden="true"
          className="w-7 h-7 rounded-lg ring-1 ring-black/5 dark:ring-white/10 shrink-0"
        />
        <p className="text-sm text-[#18181B] dark:text-[#F4F4F6] font-semibold">
          Scan to join on any phone
        </p>
      </div>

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
          className="font-mono-tabular text-3xl sm:text-4xl font-bold tracking-[0.14em] text-[#18181B] dark:text-[#F4F4F6] mt-1 pl-[0.14em]"
        >
          {roomCode}
        </p>
      </div>

      <div className="mt-5 w-full flex flex-wrap items-center justify-center gap-2.5">
        <button
          type="button"
          onClick={handleCopy}
          data-testid="copy-invite-link"
          className={`flex-1 min-w-[176px] min-h-[46px] px-4 py-2.5 rounded-xl border text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap ${
            copied
              ? 'bg-[#047857] dark:bg-[#059669] border-[#047857] dark:border-[#059669] text-white'
              : 'bg-[#1D4ED8] hover:bg-[#1E40AF] dark:bg-[#2563EB] dark:hover:bg-[#1D4ED8] border-[#1D4ED8] dark:border-[#2563EB] text-white shadow-sm'
          }`}
        >
          {copied ? (
            <>
              <Check className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Copied!</span>
            </>
          ) : (
            <>
              <Copy className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Copy Invite Link</span>
            </>
          )}
        </button>

        {typeof navigator !== 'undefined' && typeof navigator.share === 'function' && (
          <button
            type="button"
            onClick={handleShare}
            className="min-h-[46px] px-4 py-2.5 rounded-xl border border-[#E4E0D8] dark:border-[#2E3340] bg-white dark:bg-[#232730] hover:bg-[#F7F5F0] dark:hover:bg-[#2B303B] text-sm font-semibold text-[#18181B] dark:text-[#F4F4F6] inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0"
          >
            <Share2 className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Share</span>
          </button>
        )}
      </div>

      {copyError && (
        <div
          role="alert"
          className="mt-3 w-full text-left rounded-xl border border-[#B91C1C]/25 dark:border-[#F87171]/35 bg-[#B91C1C]/[0.06] dark:bg-[#DC2626]/15 p-3 space-y-2"
        >
          <p className="text-xs font-medium text-[#B91C1C] dark:text-[#F87171] inline-flex items-center gap-1.5">
            <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>Couldn’t copy automatically. Select the invite link below:</span>
          </p>
          <input
            type="text"
            readOnly
            value={joinUrl}
            onFocus={(e) => e.currentTarget.select()}
            aria-label="Room invite link"
            className="w-full min-h-[38px] px-2.5 rounded-lg border border-[#E4E0D8] dark:border-[#2E3340] bg-white dark:bg-[#1A1D24] font-mono-tabular text-xs text-[#18181B] dark:text-[#F4F4F6]"
          />
        </div>
      )}
    </div>
  );
}

