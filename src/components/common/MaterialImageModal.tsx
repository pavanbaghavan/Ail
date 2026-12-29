import React, { useRef, useState } from 'react';
import { Image as ImageIcon, Trash2, Upload, X } from 'lucide-react';
import { compressImageFile } from '../../utils/imageCompress';

export interface MaterialPreviewInfo {
  id?: string;
  materialCode: string;
  materialName: string;
  sapCode?: string;
  category?: string;
  specification?: string;
  unit?: string;
  currentStock?: number | string;
  rackLocation?: string;
  imageUrl?: string;
}

interface MaterialImageModalProps {
  material: MaterialPreviewInfo | null;
  onClose: () => void;
  canUpload?: boolean;
  onUpdateImage?: (id: string, imageUrl: string | undefined) => void;
}

export const MaterialImageModal: React.FC<MaterialImageModalProps> = ({
  material,
  onClose,
  canUpload = false,
  onUpdateImage,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);

  if (!material) return null;

  const allowEdit = Boolean(canUpload && onUpdateImage && material.id);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !material.id || !onUpdateImage) return;
    setUploadError(null);
    setIsProcessing(true);
    try {
      const compressed = await compressImageFile(file);
      onUpdateImage(material.id, compressed);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Failed to upload image.');
    } finally {
      setIsProcessing(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={`Material image preview for ${material.materialName}`}
    >
      <div
        className="bg-white dark:bg-slate-900 border border-gray-200 dark:border-slate-700 rounded-lg max-w-lg w-full overflow-hidden shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-gray-200 dark:border-slate-800 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h3 className="text-base font-bold text-gray-900 dark:text-white truncate">
              {material.materialName}
            </h3>
            <div className="text-xs text-gray-500 dark:text-slate-400">
              Code: {material.materialCode}
              {material.sapCode ? ` · SAP: ${material.sapCode}` : ''}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded text-gray-500 hover:text-gray-800 dark:text-slate-400 dark:hover:text-white"
            aria-label="Close preview"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Image Preview */}
        <div className="p-5 space-y-4">
          <div className="w-full h-72 bg-gray-50 dark:bg-white rounded-md border border-gray-200 dark:border-slate-300 flex items-center justify-center overflow-hidden">
            {material.imageUrl ? (
              <img
                src={material.imageUrl}
                alt={material.materialName}
                className="max-h-full max-w-full object-contain"
              />
            ) : (
              <div className="text-center text-gray-500 p-6 space-y-2">
                <ImageIcon className="w-12 h-12 mx-auto text-gray-400" />
                <div className="text-sm font-semibold">No material image uploaded yet</div>
                {allowEdit && (
                  <div className="text-xs text-gray-400">
                    Click &quot;Upload Image&quot; below to attach a photo for this material.
                  </div>
                )}
              </div>
            )}
          </div>

          {uploadError && (
            <div className="p-2.5 rounded-md bg-red-50 border border-red-200 text-red-700 text-xs">
              {uploadError}
            </div>
          )}

          {/* Material Details */}
          <div className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm border-t border-gray-200 dark:border-slate-800 pt-3">
            {material.category && (
              <div>
                <span className="text-xs text-gray-500 dark:text-slate-400 block">Category</span>
                <span className="font-semibold text-gray-900 dark:text-slate-100">{material.category}</span>
              </div>
            )}
            {material.currentStock !== undefined && (
              <div>
                <span className="text-xs text-gray-500 dark:text-slate-400 block">Current Stock</span>
                <span className="font-semibold text-gray-900 dark:text-slate-100">
                  {material.currentStock} {material.unit || ''}
                </span>
              </div>
            )}
            {material.rackLocation && (
              <div>
                <span className="text-xs text-gray-500 dark:text-slate-400 block">Rack Location</span>
                <span className="font-semibold text-gray-900 dark:text-slate-100">{material.rackLocation}</span>
              </div>
            )}
            {material.specification && (
              <div className="col-span-2">
                <span className="text-xs text-gray-500 dark:text-slate-400 block">Specification</span>
                <span className="text-gray-800 dark:text-slate-200">{material.specification}</span>
              </div>
            )}
          </div>
        </div>

        {/* Footer Actions */}
        <div className="px-5 py-3 border-t border-gray-200 dark:border-slate-800 bg-gray-50 dark:bg-slate-950 flex flex-wrap items-center justify-between gap-2">
          {allowEdit ? (
            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={handleFileChange}
                className="hidden"
              />
              <button
                type="button"
                disabled={isProcessing}
                onClick={() => fileInputRef.current?.click()}
                className="px-3.5 py-2 rounded-md bg-blue-700 hover:bg-blue-800 disabled:opacity-60 text-white text-sm font-semibold flex items-center gap-1.5"
              >
                <Upload className="w-4 h-4" />
                <span>
                  {isProcessing ? 'Uploading...' : material.imageUrl ? 'Replace Image' : 'Upload Image'}
                </span>
              </button>
              {material.imageUrl && (
                <button
                  type="button"
                  onClick={() => material.id && onUpdateImage?.(material.id, undefined)}
                  className="px-3 py-2 rounded-md border border-red-300 bg-white hover:bg-red-50 text-red-700 text-sm font-medium flex items-center gap-1.5"
                >
                  <Trash2 className="w-4 h-4" />
                  <span>Remove</span>
                </button>
              )}
            </div>
          ) : (
            <div />
          )}

          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-md border border-gray-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-gray-100 dark:hover:bg-slate-700 text-gray-800 dark:text-slate-100 text-sm font-semibold"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
