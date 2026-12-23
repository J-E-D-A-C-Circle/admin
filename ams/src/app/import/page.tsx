'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { api } from '@/lib/api';
import {
  Upload,
  AlertCircle,
  CheckCircle2,
  FileSpreadsheet,
  Download,
  Loader2,
  Play,
  X,
  FileWarning,
  ShieldAlert,
} from 'lucide-react';

export default function ImportPage() {
  const [fileContent, setFileContent] = useState<string>('');
  const [fileName, setFileName] = useState<string>('');
  const [parsedRows, setParsedRows] = useState<any[]>([]);
  const [validationErrors, setValidationErrors] = useState<string[]>([]);
  const [successMsg, setSuccessMsg] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(false);
  const [isDragging, setIsDragging] = useState<boolean>(false);
  const [userRole, setUserRole] = useState<string>('');

  useEffect(() => {
    try {
      const u = localStorage.getItem('dams_user');
      if (u) setUserRole(JSON.parse(u).role || '');
    } catch {}
  }, []);

  const canImport = userRole === 'Super Admin' || userRole === 'Asset Officer';

  // CSV Template downloader using real seeded DVLA taxonomy names
  const downloadTemplate = () => {
    const csvContent =
      'assetId,oldAssetId,name,category,subcategory,brand,model,serialNumber,purchaseValue,description,region,station,department,subLocation,assignedEmployeeId,status,acquisitionDate\n' +
      ',DVLA-OLD-0042,HP ProBook 450 G10,IT Equipment,Laptop,HP,ProBook 450 G10,SER-IMPORT-998811,14500.00,Staff workstation laptop,Greater Accra,DVLA National Head Office,IT & Technical Support,Block A Room 104,,Active,2026-01-15\n' +
      'DVLA/GAR-37/IT/PRI/001/26,,HP LaserJet Pro 4003dn,IT Equipment,Printer,HP,LaserJet Pro 4003dn,SER-IMPORT-443322,6200.00,Shared office printer,Greater Accra,Accra Main (37),Administration,Registry Desk,,Active,2026-02-10\n';

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'dams_import_template.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const processFile = (file: File) => {
    if (!file.name.toLowerCase().endsWith('.csv') && file.type !== 'text/csv') {
      setErrorMsg('Please upload a valid .csv file.');
      return;
    }

    setFileName(file.name);
    setErrorMsg('');
    setSuccessMsg('');
    setValidationErrors([]);

    const reader = new FileReader();
    reader.onload = (event) => {
      const text = (event.target?.result as string) || '';
      setFileContent(text);
      parseCSV(text);
    };
    reader.readAsText(file);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    processFile(file);
  };

  const handleDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (!isDragging) setIsDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      processFile(file);
    }
  };

  const parseCSV = (text: string) => {
    const lines = text
      .replace(/^\uFEFF/, '')
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line.length > 0);
    if (lines.length < 2) {
      setErrorMsg('The uploaded file is empty or does not contain data rows.');
      setParsedRows([]);
      return;
    }

    const headers = lines[0].split(',').map((h) => h.trim().replace(/^["']|["']$/g, ''));
    const rows = [];
    const localErrors: string[] = [];

    const requiredHeaders = ['name', 'category', 'subcategory', 'serialNumber', 'region', 'station', 'department'];
    const missingHeaders = requiredHeaders.filter((req) => !headers.includes(req));

    if (missingHeaders.length > 0) {
      setErrorMsg(`Missing required headers: ${missingHeaders.join(', ')}`);
      setParsedRows([]);
      return;
    }

    const seenSerials = new Set<string>();
    const seenAssetIds = new Set<string>();

    for (let i = 1; i < lines.length; i++) {
      const line = lines[i];
      const values = line
        .split(/,(?=(?:(?:[^"]*"){2})*[^"]*$)/)
        .map((v) => v.trim().replace(/^["']|["']$/g, '').replace(/""/g, '"'));

      if (values.length < headers.length) {
        localErrors.push(`Row ${i}: Column count mismatch (expected ${headers.length}, got ${values.length})`);
        continue;
      }

      const row: Record<string, string> = {};
      headers.forEach((header, index) => {
        row[header] = values[index] || '';
      });

      const rowNum = i;
      requiredHeaders.forEach((req) => {
        if (!row[req]) {
          localErrors.push(`Row ${rowNum}: Required field "${req}" is empty`);
        }
      });

      if (row.serialNumber) {
        const snKey = row.serialNumber.toLowerCase();
        if (seenSerials.has(snKey)) {
          localErrors.push(`Row ${rowNum}: Duplicate serial number "${row.serialNumber}" within file`);
        } else {
          seenSerials.add(snKey);
        }
      }

      if (row.assetId) {
        const idKey = row.assetId.toLowerCase();
        if (/\s/.test(row.assetId)) {
          localErrors.push(`Row ${rowNum}: Asset ID "${row.assetId}" must not contain spaces`);
        } else if (seenAssetIds.has(idKey)) {
          localErrors.push(`Row ${rowNum}: Duplicate Asset ID "${row.assetId}" within file`);
        } else {
          seenAssetIds.add(idKey);
        }
      }

      rows.push(row);
    }

    setParsedRows(rows);
    setValidationErrors(localErrors);
  };

  const handleImport = async () => {
    if (parsedRows.length === 0 || validationErrors.length > 0) return;
    setLoading(true);
    setErrorMsg('');
    setSuccessMsg('');

    try {
      const res = await api.importAssets({ items: parsedRows });
      setSuccessMsg(res.message || 'Assets imported successfully.');
      setParsedRows([]);
      setFileName('');
      setFileContent('');
      setValidationErrors([]);
    } catch (err: any) {
      if (err?.errors && Array.isArray(err.errors) && err.errors.length > 0) {
        setValidationErrors(err.errors.map((e: any) => (typeof e === 'string' ? e : e.message || JSON.stringify(e))));
        setErrorMsg('Import failed due to database or validation errors listed below.');
      } else {
        setErrorMsg(err?.message || 'Import failed.');
      }
    } finally {
      setLoading(false);
    }
  };

  const clearFile = () => {
    setFileName('');
    setFileContent('');
    setParsedRows([]);
    setValidationErrors([]);
    setErrorMsg('');
    setSuccessMsg('');
  };

  if (userRole && !canImport) {
    return (
      <div className="max-w-xl mx-auto mt-16 p-8 bg-slate-900 border border-slate-800 rounded-2xl text-center space-y-4">
        <ShieldAlert className="w-10 h-10 text-amber-400 mx-auto" />
        <h1 className="text-xl font-bold text-white">Read-Only Access</h1>
        <p className="text-sm text-slate-400">
          Your role (<span className="font-semibold text-slate-200">{userRole}</span>) does not have permission to bulk-import assets.
        </p>
        <Link
          href="/assets"
          className="inline-flex items-center px-4 py-2 bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold rounded-lg text-sm"
        >
          Return to Asset Registry
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-5xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-white">Bulk Import Assets</h1>
          <p className="text-sm text-slate-400">Import assets from a CSV file into the database in bulk</p>
        </div>
        <button
          type="button"
          onClick={downloadTemplate}
          className="flex items-center space-x-2 px-4 py-2 border border-slate-700 hover:bg-slate-800 text-slate-300 font-medium rounded-lg text-sm transition-colors cursor-pointer"
        >
          <Download className="w-4 h-4" />
          <span>Download CSV Template</span>
        </button>
      </div>

      {successMsg && (
        <div className="flex items-center space-x-3 p-4 bg-emerald-950/40 border border-emerald-900/50 text-emerald-200 rounded-xl text-sm">
          <CheckCircle2 className="w-5 h-5 text-emerald-400 flex-shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      {errorMsg && (
        <div className="flex items-start space-x-3 p-4 bg-red-950/40 border border-red-900/50 text-red-200 rounded-xl text-sm">
          <AlertCircle className="w-5 h-5 text-red-400 flex-shrink-0 mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* File Upload Zone with Drag & Drop */}
      {!fileName ? (
        <div
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          className={`border-2 border-dashed rounded-2xl p-10 text-center transition-all ${
            isDragging
              ? 'border-amber-500 bg-amber-500/10'
              : 'border-slate-800 hover:border-amber-500/50 bg-slate-900/30 hover:bg-slate-900/50'
          }`}
        >
          <Upload className={`w-12 h-12 mx-auto mb-4 ${isDragging ? 'text-amber-400' : 'text-slate-500'}`} />
          <p className="text-sm font-semibold text-white mb-1">
            {isDragging ? 'Drop your CSV file here' : 'Upload CSV File'}
          </p>
          <p className="text-xs text-slate-500 mb-6">
            Drag and drop your CSV file here, or click to browse (supports purchaseValue, subLocation &amp; status)
          </p>
          <label className="px-5 py-2.5 bg-slate-900 border border-slate-700 text-slate-300 hover:bg-slate-800 rounded-lg text-sm font-bold cursor-pointer transition-colors">
            Browse Files
            <input type="file" accept=".csv" onChange={handleFileChange} className="hidden" />
          </label>
        </div>
      ) : (
        <div className="p-4 bg-slate-900 border border-slate-800 rounded-xl flex items-center justify-between">
          <div className="flex items-center space-x-3">
            <FileSpreadsheet className="w-8 h-8 text-emerald-500" />
            <div>
              <p className="text-sm font-medium text-white">{fileName}</p>
              <p className="text-xs text-slate-500">
                {parsedRows.length} {parsedRows.length === 1 ? 'row' : 'rows'} detected
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={clearFile}
            className="p-1.5 hover:bg-slate-800 rounded-lg text-slate-400 hover:text-white transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      )}

      {/* Validation Errors */}
      {validationErrors.length > 0 && (
        <div className="p-5 bg-red-950/20 border border-red-900/30 rounded-xl space-y-3">
          <div className="flex items-center space-x-2 text-sm font-bold text-red-400">
            <FileWarning className="w-5 h-5" />
            <span>Validation Issues Found ({validationErrors.length})</span>
          </div>
          <p className="text-xs text-slate-400">
            Please resolve the issues in your file and upload again. Duplicate Asset IDs, duplicate serial numbers, invalid statuses, or unrecognized CMS names will block import.
          </p>
          <div className="max-h-56 overflow-y-auto border border-red-950 bg-red-950/10 rounded-lg p-3 space-y-1.5 scrollbar">
            {validationErrors.map((err, i) => (
              <div key={i} className="text-xs text-red-300/90 font-mono">
                • {err}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Preview Table */}
      {parsedRows.length > 0 && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-white uppercase tracking-wider">File Preview</h2>
            <button
              type="button"
              onClick={handleImport}
              disabled={loading || validationErrors.length > 0}
              className="px-5 py-2.5 bg-amber-500 hover:bg-amber-600 disabled:opacity-50 disabled:hover:bg-amber-500 text-slate-950 font-bold rounded-lg text-sm flex items-center space-x-2 transition-colors cursor-pointer"
            >
              {loading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Importing...</span>
                </>
              ) : (
                <>
                  <Play className="w-4 h-4 fill-slate-950" />
                  <span>Start Bulk Import</span>
                </>
              )}
            </button>
          </div>

          <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden">
            <div className="overflow-x-auto max-h-96 scrollbar">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-slate-800 bg-slate-900/60 sticky top-0">
                    <th className="px-3 py-2.5 text-left font-semibold text-slate-400 uppercase tracking-wider">Asset ID</th>
                    <th className="px-3 py-2.5 text-left font-semibold text-slate-400 uppercase tracking-wider">Name</th>
                    <th className="px-3 py-2.5 text-left font-semibold text-slate-400 uppercase tracking-wider">Category</th>
                    <th className="px-3 py-2.5 text-left font-semibold text-slate-400 uppercase tracking-wider">Subcategory</th>
                    <th className="px-3 py-2.5 text-left font-semibold text-slate-400 uppercase tracking-wider">Serial Number</th>
                    <th className="px-3 py-2.5 text-left font-semibold text-slate-400 uppercase tracking-wider">Value (GHS)</th>
                    <th className="px-3 py-2.5 text-left font-semibold text-slate-400 uppercase tracking-wider">Region / Station</th>
                    <th className="px-3 py-2.5 text-left font-semibold text-slate-400 uppercase tracking-wider">Department</th>
                  </tr>
                </thead>
                <tbody>
                  {parsedRows.slice(0, 100).map((row, i) => (
                    <tr key={i} className="border-t border-slate-800/60">
                      <td className="px-3 py-2.5 text-slate-400 font-mono">{row.assetId || 'Auto-generated'}</td>
                      <td className="px-3 py-2.5 text-slate-200 font-medium">{row.name}</td>
                      <td className="px-3 py-2.5 text-slate-300">{row.category}</td>
                      <td className="px-3 py-2.5 text-slate-300">{row.subcategory}</td>
                      <td className="px-3 py-2.5 text-slate-300 font-mono">{row.serialNumber}</td>
                      <td className="px-3 py-2.5 text-slate-300 font-mono">{row.purchaseValue || '—'}</td>
                      <td className="px-3 py-2.5 text-slate-300">
                        {row.station}, {row.region}
                        {row.subLocation ? ` (${row.subLocation})` : ''}
                      </td>
                      <td className="px-3 py-2.5 text-slate-300">{row.department}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {parsedRows.length > 100 && (
              <div className="p-3 bg-slate-900/40 border-t border-slate-800 text-center text-xs text-slate-500">
                Showing first 100 rows. {parsedRows.length - 100} more rows are loaded.
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
