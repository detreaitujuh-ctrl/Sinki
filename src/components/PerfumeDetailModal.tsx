import React, { useState } from 'react';
import { X, Heart, Check, ShoppingBag } from 'lucide-react';
import {
  PerfumeItem,
  CollectionCategoryKey,
  COLLECTION_CATEGORIES,
} from '../data/perfumes';
import {
  COLLECTION_BOTTLE_SIZES,
  CollectionBottleSize,
  getPerfumeBottleUnitPrice,
  addToCart,
} from '../utils/cartStorage';
import { playInteractionSound } from '../utils/soundEngine';
import { Category3DIcon } from './Category3DIcon';

import modalDailyFreshImg from '../assets/images/modal_daily_fresh_1794664133211.webp';
import modalProfessionalImg from '../assets/images/modal_professional_1794664134621.webp';
import modalAttractionImg from '../assets/images/modal_attraction_1794664138728.webp';
import modalLuxuryImg from '../assets/images/modal_luxury_1794664135245.webp';
import modalViralHitsImg from '../assets/images/modal_viral_hits_1794664135877.webp';
import modalNewTrendingImg from '../assets/images/modal_new_trending_1794664138504.webp';

const MODAL_CATEGORY_BACKDROP: Record<CollectionCategoryKey, string> = {
  daily_fresh: modalDailyFreshImg,
  professional: modalProfessionalImg,
  attraction: modalAttractionImg,
  luxury: modalLuxuryImg,
  viral_hits: modalViralHitsImg,
  new_trending: modalNewTrendingImg,
};

const MODAL_CATEGORY_AURA: Record<
  CollectionCategoryKey,
  { glow: string; objectPos: string; accentLabel: string }
> = {
  daily_fresh: {
    glow: 'radial-gradient(85% 80% at 88% 82%, rgba(56, 189, 248, 0.24) 0%, rgba(16, 185, 129, 0.14) 48%, transparent 82%)',
    objectPos: 'object-[85%_85%]',
    accentLabel: 'text-sky-200',
  },
  professional: {
    glow: 'radial-gradient(85% 80% at 88% 76%, rgba(167, 243, 208, 0.18) 0%, rgba(16, 185, 129, 0.12) 48%, transparent 82%)',
    objectPos: 'object-[88%_76%]',
    accentLabel: 'text-[#D8F3E4]',
  },
  attraction: {
    glow: 'radial-gradient(85% 80% at 86% 80%, rgba(244, 63, 94, 0.24) 0%, rgba(16, 185, 129, 0.12) 48%, transparent 82%)',
    objectPos: 'object-[84%_78%]',
    accentLabel: 'text-rose-200',
  },
  luxury: {
    glow: 'radial-gradient(85% 80% at 88% 80%, rgba(184, 245, 208, 0.20) 0%, rgba(16, 185, 129, 0.14) 48%, transparent 82%)',
    objectPos: 'object-[88%_82%]',
    accentLabel: 'text-[#E6FAF0]',
  },
  viral_hits: {
    glow: 'radial-gradient(85% 80% at 88% 78%, rgba(167, 243, 208, 0.20) 0%, rgba(16, 185, 129, 0.12) 48%, transparent 82%)',
    objectPos: 'object-[88%_82%]',
    accentLabel: 'text-[#CFFAEA]',
  },
  new_trending: {
    glow: 'radial-gradient(85% 80% at 88% 82%, rgba(163, 230, 53, 0.22) 0%, rgba(16, 185, 129, 0.14) 48%, transparent 82%)',
    objectPos: 'object-[86%_84%]',
    accentLabel: 'text-lime-200',
  },
};

const FLOATING_CARD_STYLE: React.CSSProperties = {
  background:
    'linear-gradient(98deg, rgba(4, 15, 9, 0.72) 0%, rgba(4, 15, 9, 0.42) 58%, rgba(4, 15, 9, 0.14) 100%)',
  boxShadow:
    '0 10px 24px -6px rgba(0, 0, 0, 0.52), inset 0 1px 0 0 rgba(255, 255, 255, 0.20)',
};

interface PerfumeDetailModalProps {
  perfume: PerfumeItem | null;
  activeCategory?: CollectionCategoryKey | null;
  onClose: () => void;
  onShowToast?: (msg: string) => void;
  onCartUpdated?: () => void;
  favorites?: string[];
  onToggleFavorite?: (id: string, name: string) => void;
}

export const PerfumeDetailModal: React.FC<PerfumeDetailModalProps> = ({
  perfume,
  activeCategory,
  onClose,
  onShowToast,
  onCartUpdated,
  favorites = [],
  onToggleFavorite,
}) => {
  const [selectedBottleSize, setSelectedBottleSize] = useState<CollectionBottleSize>(30);
  const [bottleQty, setBottleQty] = useState<number>(1);

  if (!perfume) return null;

  const isFav = favorites.includes(perfume.id);
  const resolvedCategory: CollectionCategoryKey =
    activeCategory ||
    (Array.isArray(perfume.collectionCategories) && perfume.collectionCategories[0]) ||
    'luxury';

  const categoryMeta = COLLECTION_CATEGORIES.find((c) => c.id === resolvedCategory);
  const categoryBackdropImg = MODAL_CATEGORY_BACKDROP[resolvedCategory];
  const categoryAura = MODAL_CATEGORY_AURA[resolvedCategory];

  const perMlBadge = perfume.collectionCategories?.includes('new_trending')
    ? 'Rp4.000/ml'
    : perfume.collectionCategories?.includes('viral_hits')
    ? 'Rp3.000/ml'
    : null;
  const selectedUnitPrice = selectedBottleSize
    ? getPerfumeBottleUnitPrice(selectedBottleSize, perfume)
    : null;
  const selectedTotalPrice = selectedUnitPrice ? selectedUnitPrice * bottleQty : null;

  const handleAddToCart = () => {
    if (!selectedBottleSize) return;

    playInteractionSound('glassTap');
    const unitPrice = getPerfumeBottleUnitPrice(selectedBottleSize, perfume);
    const totalPrice = unitPrice * bottleQty;

    addToCart({
      perfumeId: perfume.id,
      name: perfume.name,
      size: selectedBottleSize,
      quantity: bottleQty,
      unitPrice,
    });

    onCartUpdated?.();
    onShowToast?.(
      `Berhasil masuk keranjang: ${perfume.name} (${selectedBottleSize} ml × ${bottleQty} — Rp${totalPrice.toLocaleString('id-ID')})`
    );
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/78 flex items-end justify-center px-0 sm:px-3 pt-3 pb-[calc(80px+env(safe-area-inset-bottom,0px))] sinki-backdrop-in"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-md max-h-[calc(100dvh-96px)] md:max-h-[calc(92dvh-96px)] sinki-arch-modal sinki-modal-has-backdrop border-t border-b sm:border rounded-t-[14px] sm:rounded-[14px] flex flex-col overflow-hidden sinki-sheet-elevation"
        onClick={(e) => e.stopPropagation()}
      >
        {/* LAYER 1 (2.5D DEPTH BACKDROP): Crisp WebP Category Art + Aura Glow + Directional Scrim */}
        <div
          aria-hidden="true"
          className="pointer-events-none !absolute inset-0 !z-0 overflow-hidden rounded-[inherit]"
        >
          <img
            src={categoryBackdropImg}
            alt=""
            decoding="async"
            referrerPolicy="no-referrer"
            className={`w-full h-full object-cover ${categoryAura.objectPos} sinki-modal-depth-art select-none`}
          />
          <div
            className="absolute inset-0 opacity-95"
            style={{ background: categoryAura.glow }}
          />
          {/* Left-only readability scrim: keeps left text razor-sharp while right artwork stays 100% sharp & vivid */}
          <div
            className="absolute inset-0"
            style={{
              background:
                'linear-gradient(96deg, rgba(3, 11, 7, 0.84) 0%, rgba(3, 11, 7, 0.50) 44%, rgba(3, 11, 7, 0.08) 78%, transparent 100%)',
            }}
          />
          <div
            className="absolute inset-0"
            style={{
              background:
                'linear-gradient(180deg, rgba(3, 11, 7, 0.45) 0%, transparent 22%, transparent 72%, rgba(3, 11, 7, 0.62) 100%)',
            }}
          />
        </div>

        {/* ZONE 1 (2.5D FLOATING HEADER): Clean White & Dew-Mint Crystal (Zero Yellow) */}
        <div
          className="relative z-10 shrink-0 flex items-start justify-between gap-3 px-4 pt-3.5 pb-2.5 border-b border-white/15"
          style={{
            background:
              'linear-gradient(96deg, rgba(4, 14, 8, 0.72) 0%, rgba(4, 14, 8, 0.34) 65%, rgba(4, 14, 8, 0.14) 100%)',
            boxShadow: '0 6px 18px rgba(0, 0, 0, 0.32), inset 0 1px 0 rgba(255, 255, 255, 0.20)',
          }}
        >
          <div className="min-w-0 flex-1">
            <div className="flex items-center flex-wrap gap-1.5 mb-1">
              <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-black/48 border border-white/22 shadow-[0_2px_8px_rgba(0,0,0,0.4),inset_0_1px_0_rgba(255,255,255,0.2)]">
                <Category3DIcon
                  id={resolvedCategory}
                  sizeClass="w-3.5 h-3.5"
                  idPrefix={`modal-${perfume.id}`}
                />
                <span
                  className={`font-body text-[11px] font-semibold tracking-[0.02em] leading-none ${categoryAura.accentLabel}`}
                >
                  {categoryMeta?.title || 'SINKI Signature'}
                </span>
              </span>
              {perMlBadge && (
                <span className="font-body text-[11px] font-semibold tabular-nums px-2 py-0.5 rounded-full bg-emerald-400/18 border border-[#B8F5D0]/45 text-[#D8FBE6] leading-none shadow-[0_2px_8px_rgba(0,0,0,0.35)]">
                  {perMlBadge}
                </span>
              )}
            </div>
            <h3 className="font-heading text-[17px] sm:text-[18px] font-bold text-white tracking-[-0.015em] leading-[1.22] break-words drop-shadow-[0_2px_8px_rgba(0,0,0,0.9)]">
              {perfume.name}
            </h3>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {onToggleFavorite && (
              <button
                type="button"
                onClick={() => onToggleFavorite(perfume.id, perfume.name)}
                className="w-8 h-8 rounded-[8px] bg-black/50 border border-white/22 hover:border-[#B8F5D0]/70 shadow-[0_4px_12px_rgba(0,0,0,0.42),inset_0_1px_0_rgba(255,255,255,0.18)] flex items-center justify-center text-white/90 hover:text-rose-400 transition-colors sinki-cushion-press-sm"
                title="Simpan ke favorit"
              >
                <Heart
                  size={15}
                  className={isFav ? 'fill-rose-500 text-rose-500' : ''}
                />
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="w-8 h-8 rounded-[8px] bg-black/50 border border-white/22 hover:border-[#B8F5D0]/70 shadow-[0_4px_12px_rgba(0,0,0,0.42),inset_0_1px_0_rgba(255,255,255,0.18)] flex items-center justify-center text-white/90 hover:text-white transition-colors sinki-cushion-press-sm"
              title="Tutup detail"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        {/* ZONE 2 (2.5D FLOATING CRYSTAL CARDS): Pure White & Dew-Mint Accent (Zero Yellow) */}
        <div className="relative z-10 flex-1 min-h-0 overflow-y-auto no-scrollbar px-4 pt-3 pb-3.5 space-y-2.5">
          {/* Fragrance Profile */}
          <div className="space-y-2 font-body">
            <div
              style={FLOATING_CARD_STYLE}
              className="p-2.5 rounded-[10px] border border-[#B8F5D0]/26 space-y-0.5"
            >
              <span className="text-[11.5px] font-semibold text-white/80 block leading-tight drop-shadow-[0_1px_4px_rgba(0,0,0,0.9)]">
                Karakter Aroma
              </span>
              <p className="text-[13px] text-white font-normal leading-[1.48] drop-shadow-[0_1px_5px_rgba(0,0,0,0.85)] pr-6">
                {perfume.tagline || '-'}
              </p>
            </div>

            {perfume.usageRecommendation && perfume.usageRecommendation.trim() !== '' && (
              <div
                style={FLOATING_CARD_STYLE}
                className="p-2.5 rounded-[10px] border border-[#B8F5D0]/26 space-y-0.5"
              >
                <span className="text-[11.5px] font-semibold text-white/80 block leading-tight drop-shadow-[0_1px_4px_rgba(0,0,0,0.9)]">
                  Cocok Digunakan Saat:
                </span>
                <p className="text-[13px] text-white font-normal leading-[1.48] drop-shadow-[0_1px_5px_rgba(0,0,0,0.85)] pr-6">
                  {perfume.usageRecommendation}
                </p>
              </div>
            )}

            {perfume.accords && perfume.accords.length > 0 && (
              <div
                style={FLOATING_CARD_STYLE}
                className="p-2.5 rounded-[10px] border border-[#B8F5D0]/26 space-y-1.5"
              >
                <span className="text-[11.5px] font-semibold text-white/80 block leading-tight drop-shadow-[0_1px_4px_rgba(0,0,0,0.9)]">
                  Komposisi Notes
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {perfume.accords.map((note, idx) => (
                    <span
                      key={`${note}-${idx}`}
                      className="font-body px-2.5 py-0.5 rounded-[6px] bg-black/52 border border-white/20 text-[12px] font-medium text-white leading-tight shadow-[0_3px_8px_rgba(0,0,0,0.38),inset_0_1px_0_rgba(255,255,255,0.16)]"
                    >
                      {note}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Bottle Size Selector (10 ml, 20 ml, 30 ml, 50 ml, 100 ml) */}
          <div className="pt-0.5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="font-body text-xs font-semibold text-white/85 leading-tight drop-shadow-[0_1px_4px_rgba(0,0,0,0.9)]">
                Pilih Ukuran Botol
              </span>
              <span className="font-body text-[11.5px] font-semibold tabular-nums text-[#B8F5D0] flex items-center gap-1 leading-tight drop-shadow-[0_1px_4px_rgba(0,0,0,0.9)]">
                <Check size={12} className="text-[#B8F5D0]" /> {selectedBottleSize} ml dipilih
              </span>
            </div>

            <div className="grid grid-cols-5 gap-1.5">
              {COLLECTION_BOTTLE_SIZES.map((size) => {
                const isSelected = selectedBottleSize === size;
                return (
                  <button
                    key={size}
                    type="button"
                    onClick={() => {
                      playInteractionSound('glassTap');
                      setSelectedBottleSize(size);
                    }}
                    style={
                      isSelected
                        ? {
                            background:
                              'linear-gradient(155deg, rgba(184, 245, 208, 0.24) 0%, rgba(16, 185, 129, 0.22) 100%)',
                          }
                        : {
                            background:
                              'linear-gradient(160deg, rgba(5, 16, 10, 0.62) 0%, rgba(5, 16, 10, 0.34) 100%)',
                          }
                    }
                    className={`font-body py-2 px-1 rounded-[8px] border text-center tabular-nums whitespace-nowrap sinki-cushion-press-sm transition-transform duration-150 ${
                      isSelected
                        ? 'border-[#B8F5D0]/85 text-white font-semibold shadow-[0_6px_16px_rgba(0,0,0,0.45),0_0_14px_rgba(184,245,208,0.28),inset_0_1px_0_rgba(255,255,255,0.42)]'
                        : 'border-white/22 hover:border-[#B8F5D0]/60 text-white/90 font-medium shadow-[0_4px_12px_rgba(0,0,0,0.36),inset_0_1px_0_rgba(255,255,255,0.16)]'
                    }`}
                  >
                    <span className="text-xs block leading-none font-medium drop-shadow-[0_1px_3px_rgba(0,0,0,0.85)]">
                      {size} ml
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* ZONE 3: Sticky Bottom Action Bar (Seamless Translucent Depth Footer) */}
        <div
          className="relative z-10 shrink-0 border-t border-white/15 px-4 pt-2.5 pb-3 space-y-2"
          style={{
            background:
              'linear-gradient(180deg, rgba(4, 13, 8, 0.56) 0%, rgba(3, 10, 6, 0.84) 100%)',
            boxShadow: '0 -10px 26px rgba(0, 0, 0, 0.52), inset 0 1px 0 rgba(255, 255, 255, 0.16)',
          }}
        >
          {selectedUnitPrice && selectedTotalPrice ? (
            <div
              style={FLOATING_CARD_STYLE}
              className="flex items-center justify-between gap-3 px-3 py-1.5 rounded-[10px] border border-[#B8F5D0]/26"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 font-body text-[11.5px] font-medium text-white/80 tabular-nums leading-tight">
                  <span>Ukuran {selectedBottleSize} ml</span>
                  {bottleQty > 1 && (
                    <span className="text-white/65 font-normal">
                      · Rp{selectedUnitPrice.toLocaleString('id-ID')}/btl
                    </span>
                  )}
                </div>
                <span className="font-body text-[17px] sm:text-lg font-bold tabular-nums text-white leading-tight block mt-0.5 drop-shadow-[0_1px_4px_rgba(0,0,0,0.85)]">
                  Rp{selectedTotalPrice.toLocaleString('id-ID')}
                </span>
              </div>

              {/* Quantity Stepper */}
              <div className="flex items-center gap-2 bg-black/50 px-2 py-1 rounded-[7px] border border-white/22 shadow-[0_3px_10px_rgba(0,0,0,0.38),inset_0_1px_0_rgba(255,255,255,0.14)] shrink-0">
                <button
                  type="button"
                  onClick={() => setBottleQty((prev) => Math.max(1, prev - 1))}
                  aria-label="Kurangi jumlah botol"
                  className="font-body w-6 h-6 rounded-[5px] bg-white/14 hover:bg-white/24 text-white text-xs font-semibold flex items-center justify-center sinki-cushion-press-sm"
                >
                  -
                </button>
                <span className="font-body text-xs sm:text-[13px] font-semibold text-white min-w-5 text-center tabular-nums">
                  {bottleQty}
                </span>
                <button
                  type="button"
                  onClick={() => setBottleQty((prev) => prev + 1)}
                  aria-label="Tambah jumlah botol"
                  className="font-body w-6 h-6 rounded-[5px] bg-white/14 hover:bg-white/24 text-white text-xs font-semibold flex items-center justify-center sinki-cushion-press-sm"
                >
                  +
                </button>
              </div>
            </div>
          ) : null}

          {/* Big CTA Button (Luminous Pearl-Mint Crystal, Zero Yellow) */}
          <button
            type="button"
            onClick={handleAddToCart}
            className="w-full py-2.5 px-4 rounded-[10px] font-body font-semibold text-[13px] flex items-center justify-center gap-2 transition-transform duration-150 shadow-[0_8px_22px_rgba(0,0,0,0.5),inset_0_1px_0_rgba(255,255,255,0.9)] sinki-cushion-press bg-gradient-to-r from-[#FFFFFF] via-[#E8FFF2] to-[#B8F5D0] hover:brightness-105 active:scale-[0.98] text-[#051a0f] cursor-pointer"
          >
            <ShoppingBag size={15} className="shrink-0 text-[#051a0f]" />
            <span>Masukkan ke Tas Belanja</span>
          </button>
        </div>
      </div>
    </div>
  );
};
