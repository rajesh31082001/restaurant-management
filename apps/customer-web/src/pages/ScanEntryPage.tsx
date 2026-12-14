import { QrCode } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { CustomerLayout } from '@/layouts/CustomerLayout';

export function ScanEntryPage() {
  const navigate = useNavigate();
  const [tokenInput, setTokenInput] = useState('');

  const handleOpen = (e: FormEvent) => {
    e.preventDefault();
    const cleaned = tokenInput.trim();
    if (!cleaned) return;
    const token = cleaned.includes('/t/')
      ? cleaned.split('/t/').pop()!.split(/[?#]/)[0]
      : cleaned;
    navigate(`/t/${encodeURIComponent(token)}`);
  };

  return (
    <CustomerLayout>
      <main className="flex min-h-screen flex-col items-center justify-center px-5">
        <div className="w-full max-w-md rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-orange-100 text-orange-600">
            <QrCode className="h-7 w-7" />
          </div>
          <h1 className="mt-4 text-center text-xl font-bold text-stone-900">
            Scan Table QR Code
          </h1>
          <p className="mt-1.5 text-center text-sm text-stone-600">
            Point your phone camera at the QR code on your dining table to open
            the digital menu and order directly.
          </p>

          <form onSubmit={handleOpen} className="mt-6 space-y-3">
            <Input
              placeholder="Or paste table QR token / URL..."
              value={tokenInput}
              onChange={(e) => setTokenInput(e.target.value)}
            />
            <Button type="submit" className="w-full" size="lg">
              Open Table Menu
            </Button>
          </form>
        </div>
      </main>
    </CustomerLayout>
  );
}
