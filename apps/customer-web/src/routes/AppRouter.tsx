import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { DeliveryOrderingPage } from '@/pages/DeliveryOrderingPage';
import { ScanEntryPage } from '@/pages/ScanEntryPage';
import { TableOrderingPage } from '@/pages/TableOrderingPage';

export function AppRouter() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<ScanEntryPage />} />
        <Route path="/t/:token" element={<TableOrderingPage />} />
        <Route path="/d/:deliveryToken" element={<DeliveryOrderingPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
}
