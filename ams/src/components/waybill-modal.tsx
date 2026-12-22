'use client';

import React from 'react';
import { createPortal } from 'react-dom';
import { QRCodeSVG } from 'qrcode.react';
import { Printer, X, FileCheck2 } from 'lucide-react';
import { formatDate, formatDateTime } from '@/lib/utils';

export interface WaybillData {
  referenceNo: string;
  assetId: string;
  assetName: string;
  serialNumber?: string | null;
  categoryName?: string | null;
  brand?: string | null;
  model?: string | null;
  fromRegion?: string | null;
  fromStation?: string | null;
  fromDepartment?: string | null;
  fromCustodian?: string | null;
  toRegion?: string | null;
  toStation?: string | null;
  toDepartment?: string | null;
  toCustodian?: string | null;
  reason?: string | null;
  date?: string | Date | null;
  authorizedBy?: string | null;
  mode?: 'transfer' | 'handover';
}

export function WaybillModal({
  open,
  data,
  onClose,
}: {
  open: boolean;
  data: WaybillData | null;
  onClose: () => void;
}) {
  if (!open || !data || typeof document === 'undefined') return null;

  const qrValue =
    typeof window !== 'undefined'
      ? `${window.location.origin}/assets/${encodeURIComponent(data.assetId)}`
      : `/assets/${encodeURIComponent(data.assetId)}`;

  const isTransfer = data.mode !== 'handover';

  return createPortal(
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/80 backdrop-blur-xs p-4 overflow-y-auto print:static print:inset-auto print:bg-white print:p-0 print:block">
      <div className="w-full max-w-3xl bg-white text-slate-900 rounded-2xl shadow-2xl overflow-hidden print:rounded-none print:shadow-none print:max-w-none print:w-full">
        {/* Modal Toolbar (Hidden in print) */}
        <div className="flex items-center justify-between px-6 py-4 bg-slate-900 text-white border-b border-slate-800 print:hidden">
          <div className="flex items-center space-x-2">
            <FileCheck2 className="w-5 h-5 text-emerald-400" />
            <div>
              <h3 className="text-sm font-bold text-white">
                {isTransfer ? 'Official Asset Transfer Waybill' : 'Official Asset Custody Handover Sheet'}
              </h3>
              <p className="text-[11px] text-slate-400 font-mono">{data.referenceNo}</p>
            </div>
          </div>
          <div className="flex items-center space-x-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold rounded-lg inline-flex items-center space-x-1.5 transition-colors cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Print Waybill</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-2 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800 transition-colors cursor-pointer"
              aria-label="Close waybill"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Printable Document Sheet */}
        <div id="ams-waybill-sheet" className="p-8 space-y-6 bg-white text-slate-900 print:p-6">
          {/* Official DVLA Header */}
          <div className="flex items-start justify-between border-b-2 border-slate-900 pb-4 gap-4">
            <div className="flex items-center space-x-4">
              <div className="w-16 h-16 rounded-xl border border-slate-300 bg-white flex items-center justify-center overflow-hidden shrink-0">
                <img src="/logo.png" alt="DVLA Ghana" className="w-full h-full object-contain scale-[1.15]" />
              </div>
              <div>
                <p className="text-[11px] font-extrabold tracking-[0.14em] uppercase text-emerald-800">
                  Driver &amp; Vehicle Licensing Authority — Ghana
                </p>
                <h1 className="text-xl font-black tracking-tight text-slate-900 mt-0.5">
                  {isTransfer ? 'ASSET TRANSFER & HANDOVER WAYBILL' : 'ASSET CUSTODY HANDOVER CERTIFICATE'}
                </h1>
                <p className="text-xs text-slate-600 mt-0.5">
                  Ref: <span className="font-mono font-bold text-slate-900">{data.referenceNo}</span> • Issued:{' '}
                  <span className="font-medium">{formatDateTime(data.date || new Date())}</span>
                </p>
              </div>
            </div>

            <div className="flex flex-col items-center p-2 border border-slate-300 rounded-lg bg-white shrink-0">
              <QRCodeSVG value={qrValue} size={74} level="M" bgColor="#ffffff" fgColor="#0f172a" />
              <span className="text-[9px] font-mono font-bold text-slate-700 mt-1">{data.assetId}</span>
            </div>
          </div>

          {/* Asset Identification Table */}
          <div className="space-y-2">
            <h2 className="text-xs font-extrabold uppercase tracking-wider text-emerald-800">
              1. Asset Particulars
            </h2>
            <table className="w-full text-xs border border-slate-300 border-collapse">
              <tbody>
                <tr className="border-b border-slate-300">
                  <td className="p-2.5 bg-slate-100 font-bold text-slate-700 w-1/4 border-r border-slate-300">
                    Asset Tag / ID
                  </td>
                  <td className="p-2.5 font-mono font-bold text-slate-900 w-1/4 border-r border-slate-300">
                    {data.assetId}
                  </td>
                  <td className="p-2.5 bg-slate-100 font-bold text-slate-700 w-1/4 border-r border-slate-300">
                    Serial / Chassis No.
                  </td>
                  <td className="p-2.5 font-mono text-slate-900 w-1/4">
                    {data.serialNumber || 'Recorded in Registry'}
                  </td>
                </tr>
                <tr className="border-b border-slate-300">
                  <td className="p-2.5 bg-slate-100 font-bold text-slate-700 border-r border-slate-300">
                    Asset Name
                  </td>
                  <td className="p-2.5 font-semibold text-slate-900 border-r border-slate-300" colSpan={3}>
                    {data.assetName}
                    {data.brand || data.model
                      ? ` (${[data.brand, data.model].filter(Boolean).join(' ')})`
                      : ''}
                  </td>
                </tr>
                <tr>
                  <td className="p-2.5 bg-slate-100 font-bold text-slate-700 border-r border-slate-300">
                    Category
                  </td>
                  <td className="p-2.5 text-slate-900 border-r border-slate-300">
                    {data.categoryName || 'DVLA Asset'}
                  </td>
                  <td className="p-2.5 bg-slate-100 font-bold text-slate-700 border-r border-slate-300">
                    Effective Date
                  </td>
                  <td className="p-2.5 text-slate-900">{formatDate(data.date || new Date())}</td>
                </tr>
              </tbody>
            </table>
          </div>

          {/* Origin & Destination Block */}
          <div className="space-y-2">
            <h2 className="text-xs font-extrabold uppercase tracking-wider text-emerald-800">
              {isTransfer ? '2. Movement & Custody Details' : '2. Assigned Station & Custodian Details'}
            </h2>
            <div className={`grid ${isTransfer ? 'grid-cols-2' : 'grid-cols-1'} gap-4`}>
              {isTransfer && (
                <div className="border border-slate-300 rounded-lg p-3.5 space-y-1.5 text-xs">
                  <p className="text-[10px] font-extrabold uppercase tracking-wider text-slate-500 border-b border-slate-200 pb-1">
                    Origin (Handing Over)
                  </p>
                  <p>
                    <span className="font-semibold text-slate-600">Region:</span>{' '}
                    <span className="text-slate-900">{data.fromRegion || 'N/A'}</span>
                  </p>
                  <p>
                    <span className="font-semibold text-slate-600">Station:</span>{' '}
                    <span className="text-slate-900 font-semibold">{data.fromStation || 'N/A'}</span>
                  </p>
                  <p>
                    <span className="font-semibold text-slate-600">Department:</span>{' '}
                    <span className="text-slate-900">{data.fromDepartment || 'N/A'}</span>
                  </p>
                  <p>
                    <span className="font-semibold text-slate-600">Previous Custodian:</span>{' '}
                    <span className="text-slate-900">{data.fromCustodian || 'Unassigned'}</span>
                  </p>
                </div>
              )}

              <div className="border border-emerald-700/40 bg-emerald-50/40 rounded-lg p-3.5 space-y-1.5 text-xs">
                <p className="text-[10px] font-extrabold uppercase tracking-wider text-emerald-800 border-b border-emerald-200 pb-1">
                  {isTransfer ? 'Destination (Receiving)' : 'Current Assignment'}
                </p>
                <p>
                  <span className="font-semibold text-slate-600">Region:</span>{' '}
                  <span className="text-slate-900">{data.toRegion || 'N/A'}</span>
                </p>
                <p>
                  <span className="font-semibold text-slate-600">Station:</span>{' '}
                  <span className="text-slate-900 font-semibold">{data.toStation || 'N/A'}</span>
                </p>
                <p>
                  <span className="font-semibold text-slate-600">Department:</span>{' '}
                  <span className="text-slate-900">{data.toDepartment || 'N/A'}</span>
                </p>
                <p>
                  <span className="font-semibold text-slate-600">Receiving Custodian:</span>{' '}
                  <span className="text-slate-900 font-semibold">{data.toCustodian || 'Unassigned'}</span>
                </p>
              </div>
            </div>
          </div>

          {/* Reason / Remarks */}
          {data.reason && (
            <div className="border border-slate-300 rounded-lg p-3.5 text-xs">
              <p className="text-[10px] font-extrabold uppercase tracking-wider text-slate-500 mb-1">
                Transfer Purpose / Handover Remarks
              </p>
              <p className="text-slate-800 leading-relaxed">{data.reason}</p>
            </div>
          )}

          {/* Dual Signature Blocks */}
          <div className="space-y-2 pt-2">
            <h2 className="text-xs font-extrabold uppercase tracking-wider text-emerald-800">
              3. Authorization &amp; Physical Sign-Off
            </h2>
            <p className="text-[11px] text-slate-600">
              I confirm that the above-described DVLA asset has been physically inspected and handed over/received in accordance with Authority Asset Management Regulations.
            </p>
            <div className="grid grid-cols-2 gap-6 pt-4">
              <div className="border border-slate-300 rounded-lg p-4 space-y-6">
                <p className="text-[10px] font-extrabold uppercase tracking-wider text-slate-600">
                  Handing Over / Issuing Officer
                </p>
                <div className="space-y-3 text-xs">
                  <div>
                    <p className="text-[10px] text-slate-500">Name &amp; Title</p>
                    <p className="font-semibold text-slate-900 border-b border-dashed border-slate-400 pb-1 min-h-[20px]">
                      {data.authorizedBy || ''}
                    </p>
                  </div>
                  <div className="grid grid-cols-2 gap-3 pt-4">
                    <div>
                      <div className="border-b border-slate-500 h-6" />
                      <p className="text-[10px] text-slate-500 mt-1">Signature</p>
                    </div>
                    <div>
                      <div className="border-b border-slate-500 h-6" />
                      <p className="text-[10px] text-slate-500 mt-1">Date</p>
                    </div>
                  </div>
                </div>
              </div>

              <div className="border border-slate-300 rounded-lg p-4 space-y-6">
                <p className="text-[10px] font-extrabold uppercase tracking-wider text-slate-600">
                  Receiving Officer / Custodian
                </p>
                <div className="space-y-3 text-xs">
                  <div>
                    <p className="text-[10px] text-slate-500">Name &amp; Staff ID</p>
                    <p className="font-semibold text-slate-900 border-b border-dashed border-slate-400 pb-1 min-h-[20px]">
                      {data.toCustodian || ''}
                    </p>
                  </div>
                  <div className="grid grid-cols-2 gap-3 pt-4">
                    <div>
                      <div className="border-b border-slate-500 h-6" />
                      <p className="text-[10px] text-slate-500 mt-1">Signature</p>
                    </div>
                    <div>
                      <div className="border-b border-slate-500 h-6" />
                      <p className="text-[10px] text-slate-500 mt-1">Date</p>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="border-t border-slate-200 pt-3 flex items-center justify-between text-[10px] text-slate-500">
            <span>DVLA Ghana Asset Management System (DAMS)</span>
            <span>Official Property Control Document — Retain Copy for Audit</span>
          </div>
        </div>
      </div>

      <style
        dangerouslySetInnerHTML={{
          __html: `
            @media print {
              body > *:not(#ams-waybill-portal-keep) { }
              @page { size: A4 portrait; margin: 10mm; }
            }
          `,
        }}
      />
    </div>,
    document.body
  );
}
