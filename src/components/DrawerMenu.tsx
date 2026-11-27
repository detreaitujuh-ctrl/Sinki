import { BookOpen, ChevronRight, Shield, Volume2, VolumeX } from 'lucide-react';
import { getStoredArticles, fetchArticlesFromServer, ArticleItem } from '../utils/articleStorage';
import React from 'react';
import { X, LayoutGrid, MessageCircle, ShoppingBag, ExternalLink } from 'lucide-react';
import { openWhatsAppDirect } from '../utils/whatsappHelper';
import modalAttractionImg from '../assets/images/modal_attraction_1794664138728.webp';
import {
  getSoundEnabled,
  setSoundEnabled,
  getSoundVolume,
  setSoundVolume,
  playInteractionSound,
} from '../utils/soundEngine';
import {
  SocialLinks,
  getStoredSocialLinks,
  extractTikTokHandle,
  extractInstagramHandle,
} from '../utils/socialStorage';

interface DrawerMenuProps {
  isOpen: boolean;
  onClose: () => void;
  onNavigateToCollection: () => void;
  onOpenDimensiSinki?: () => void;
  socialLinks?: SocialLinks;
}

const FLOATING_CARD_STYLE: React.CSSProperties = {
  background:
    'linear-gradient(98deg, rgba(4, 15, 9, 0.68) 0%, rgba(4, 15, 9, 0.36) 58%, rgba(4, 15, 9, 0.12) 100%)',
  boxShadow:
    '0 10px 24px -6px rgba(0, 0, 0, 0.50), inset 0 1px 0 0 rgba(255, 255, 255, 0.18)',
};

const DrawerPanelAttractionBackdrop: React.FC = () => (
  <div
    aria-hidden="true"
    className="pointer-events-none !absolute inset-0 !z-0 overflow-hidden rounded-[inherit]"
  >
    {/* Single 3:4 Vertical Attraction Dewy Rose & Fallen Petals Photo */}
    <img
      src={modalAttractionImg}
      alt=""
      decoding="async"
      referrerPolicy="no-referrer"
      className="w-full h-full object-cover object-[76%_64%] sinki-modal-depth-art select-none"
    />
    {/* Crimson Rose & Emerald Botanical Aura */}
    <div
      className="absolute inset-0 opacity-95"
      style={{
        background:
          'radial-gradient(90% 75% at 78% 60%, rgba(244, 63, 94, 0.24) 0%, rgba(16, 185, 129, 0.14) 50%, transparent 82%)',
      }}
    />
    {/* Left-only readability scrim: teks kiri tetap tajam sementara mawar & kelopak di kanan tetap cerah & hidup */}
    <div
      className="absolute inset-0"
      style={{
        background:
          'linear-gradient(96deg, rgba(3, 11, 7, 0.80) 0%, rgba(3, 11, 7, 0.44) 44%, rgba(3, 11, 7, 0.06) 78%, transparent 100%)',
      }}
    />
    <div
      className="absolute inset-0"
      style={{
        background:
          'linear-gradient(180deg, rgba(3, 11, 7, 0.46) 0%, transparent 20%, transparent 74%, rgba(3, 11, 7, 0.58) 100%)',
      }}
    />
  </div>
);

export const DrawerMenu: React.FC<DrawerMenuProps> = ({
  isOpen,
  onClose,
  onNavigateToCollection,
  onOpenDimensiSinki,
  socialLinks: propSocialLinks,
}) => {
  const currentSocial = propSocialLinks || getStoredSocialLinks();
  const [isJournalOpen, setIsJournalOpen] = React.useState(false);
  const [selectedArticle, setSelectedArticle] = React.useState<ArticleItem | null>(null);
  const [articles, setArticles] = React.useState<ArticleItem[]>(() => getStoredArticles());
  const [soundActive, setSoundActive] = React.useState<boolean>(() => getSoundEnabled());
  const [soundVolume, setSoundVolumeState] = React.useState<number>(() => getSoundVolume());

  React.useEffect(() => {
    const handleSoundChange = (e: any) => {
      if (e?.detail && typeof e.detail.enabled === 'boolean') {
        setSoundActive(e.detail.enabled);
      } else {
        setSoundActive(getSoundEnabled());
      }
    };
    const handleVolumeChange = (e: any) => {
      if (e?.detail && typeof e.detail.volume === 'number') {
        setSoundVolumeState(e.detail.volume);
      } else {
        setSoundVolumeState(getSoundVolume());
      }
    };
    window.addEventListener('sinki_sound_changed', handleSoundChange);
    window.addEventListener('sinki_volume_changed', handleVolumeChange);
    return () => {
      window.removeEventListener('sinki_sound_changed', handleSoundChange);
      window.removeEventListener('sinki_volume_changed', handleVolumeChange);
    };
  }, []);

  const handleToggleSound = () => {
    const next = !soundActive;
    setSoundActive(next);
    setSoundEnabled(next);
    if (next) {
      playInteractionSound('glassTap');
    }
  };

  const handleSliderChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const newVol = parseFloat(e.target.value) / 100;
    setSoundVolumeState(newVol);
    setSoundVolume(newVol);
    playInteractionSound('glassTap');
  };

  React.useEffect(() => {
    if ((isOpen || isJournalOpen) && articles.length === 0) {
      fetchArticlesFromServer().then((list) => {
        if (Array.isArray(list) && list.length > 0) {
          setArticles(list);
        }
      });
    }
    const handleArticlesEvent = (e: any) => {
      if (e?.detail && Array.isArray(e.detail)) {
        setArticles(e.detail);
      } else {
        setArticles(getStoredArticles());
      }
    };
    window.addEventListener('sinki_articles_updated', handleArticlesEvent);
    return () => window.removeEventListener('sinki_articles_updated', handleArticlesEvent);
  }, [isOpen, isJournalOpen]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-40 flex justify-end bg-black/78 backdrop-blur-xs sinki-backdrop-in"
      onClick={onClose}
    >
      <div
        className="relative w-[285px] max-w-[85vw] h-full sinki-arch-modal sinki-modal-has-backdrop border-l border-[#B8F5D0]/30 p-5 flex flex-col justify-between sinki-drawer-slide-in overflow-y-auto overflow-x-hidden no-scrollbar font-body"
        onClick={(e) => e.stopPropagation()}
      >
        {/* 1 Foto Latar Penuh Attraction (Mawar Berembun + Kelopak Mawar Estetik seperti tab Ambil Aroma Ini) */}
        <DrawerPanelAttractionBackdrop />

        {/* Top Header & Navigation Content */}
        <div className="relative z-10">
          <div className="flex items-center justify-between pb-3.5 border-b border-white/15 sinki-heading-anim">
            <div>
              <span className="font-heading font-bold text-base tracking-[0.16em] block text-[var(--arch-gold)] transition-colors duration-200 drop-shadow-[0_2px_8px_rgba(0,0,0,0.9)] select-none">
                SINKI
              </span>
              <span className="font-body text-[11px] tracking-[0.06em] font-medium block mt-0.5 text-white/80 select-none drop-shadow-[0_1px_4px_rgba(0,0,0,0.85)]">
                Eau de Parfum
              </span>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="w-8 h-8 rounded-[8px] bg-black/50 border border-white/22 hover:border-[#B8F5D0]/70 shadow-[0_4px_12px_rgba(0,0,0,0.42),inset_0_1px_0_rgba(255,255,255,0.18)] flex items-center justify-center text-white/90 hover:text-white transition-colors sinki-cushion-press-sm"
            >
              <X size={16} />
            </button>
          </div>

          {/* Navigation Items */}
          <div className="mt-4 space-y-2">
            <span className="font-body text-[11px] font-semibold text-[#B8F5D0] pl-1 block mb-1.5 drop-shadow-[0_1px_4px_rgba(0,0,0,0.9)]">
              Menu Navigasi
            </span>

            {/* Koleksi Parfum */}
            <button
              type="button"
              onClick={() => {
                onClose();
                onNavigateToCollection();
              }}
              style={{
                ...FLOATING_CARD_STYLE,
                animation: 'sinkiCardCascade 380ms cubic-bezier(0.22, 1, 0.36, 1) 40ms both',
              }}
              className="w-full flex items-center justify-between py-2.5 px-3 rounded-[10px] border border-[#B8F5D0]/26 hover:border-[#B8F5D0]/60 text-left transition-all group sinki-cushion-press cursor-pointer"
            >
              <div className="flex items-center gap-2.5">
                <LayoutGrid size={15} className="text-[#B8F5D0] drop-shadow-[0_1px_4px_rgba(0,0,0,0.9)]" />
                <span className="text-[13px] font-medium text-white group-hover:text-[#E8FFF2] drop-shadow-[0_1px_4px_rgba(0,0,0,0.9)]">
                  Koleksi Parfum
                </span>
              </div>
              <ChevronRight size={14} className="text-white/80 group-hover:text-[#B8F5D0] group-hover:translate-x-0.5 transition-all" />
            </button>

            {/* Panduan Aroma & Jurnal SINKI */}
            <button
              type="button"
              onClick={() => setIsJournalOpen(true)}
              style={{
                ...FLOATING_CARD_STYLE,
                animation: 'sinkiCardCascade 380ms cubic-bezier(0.22, 1, 0.36, 1) 80ms both',
              }}
              className="w-full flex items-center justify-between py-2.5 px-3 rounded-[10px] border border-[#B8F5D0]/26 hover:border-[#B8F5D0]/60 text-left transition-all group sinki-cushion-press cursor-pointer"
            >
              <div className="flex items-center gap-2.5">
                <BookOpen size={15} className="text-[#B8F5D0] drop-shadow-[0_1px_4px_rgba(0,0,0,0.9)]" />
                <span className="text-[13px] font-medium text-white group-hover:text-[#E8FFF2] drop-shadow-[0_1px_4px_rgba(0,0,0,0.9)]">
                  Panduan Aroma & Tips
                </span>
              </div>
              <span className="text-[11px] font-semibold tabular-nums text-[#E8FFF2] bg-black/50 border border-[#B8F5D0]/30 px-2 py-0.5 rounded-[5px]">
                {articles.length}
              </span>
            </button>

            {/* WhatsApp Pemesanan */}
            <button
              type="button"
              onClick={() => {
                onClose();
                openWhatsAppDirect(
                  '6289636824552',
                  'Halo SINKI Parfum, saya tertarik dengan koleksi parfumnya'
                );
              }}
              style={{
                ...FLOATING_CARD_STYLE,
                animation: 'sinkiCardCascade 380ms cubic-bezier(0.22, 1, 0.36, 1) 120ms both',
              }}
              className="w-full flex items-center justify-between py-2.5 px-3 rounded-[10px] border border-[#B8F5D0]/26 hover:border-[#B8F5D0]/60 text-left transition-all group cursor-pointer sinki-cushion-press"
            >
              <div className="flex items-center gap-2.5">
                <MessageCircle size={15} className="text-emerald-400 drop-shadow-[0_1px_4px_rgba(0,0,0,0.9)]" />
                <span className="text-[13px] font-medium text-white group-hover:text-emerald-200 drop-shadow-[0_1px_4px_rgba(0,0,0,0.9)]">
                  WhatsApp Resmi
                </span>
              </div>
              <ExternalLink size={13} className="text-white/80 group-hover:text-emerald-300 transition-colors" />
            </button>

            {/* Shopee Official */}
            <a
              href={currentSocial.shopee || 'https://shopee.co.id'}
              target="_blank"
              rel="noopener noreferrer"
              style={{
                ...FLOATING_CARD_STYLE,
                animation: 'sinkiCardCascade 380ms cubic-bezier(0.22, 1, 0.36, 1) 160ms both',
              }}
              className="w-full flex items-center justify-between py-2.5 px-3 rounded-[10px] border border-[#B8F5D0]/26 hover:border-[#B8F5D0]/60 text-left transition-all group sinki-cushion-press cursor-pointer"
            >
              <div className="flex items-center gap-2.5">
                <ShoppingBag size={15} className="text-orange-400 drop-shadow-[0_1px_4px_rgba(0,0,0,0.9)]" />
                <span className="text-[13px] font-medium text-white group-hover:text-orange-200 drop-shadow-[0_1px_4px_rgba(0,0,0,0.9)]">
                  Shopee Official
                </span>
              </div>
              <ExternalLink size={13} className="text-white/80 group-hover:text-orange-300 transition-colors" />
            </a>
          </div>

          {/* Social Links */}
          <div className="mt-4 space-y-2">
            <span className="font-body text-[11px] font-semibold text-[#B8F5D0] pl-1 block mb-1.5 drop-shadow-[0_1px_4px_rgba(0,0,0,0.9)]">
              Media Sosial Resmi
            </span>

            <a
              href={currentSocial.instagram}
              target="_blank"
              rel="noopener noreferrer"
              style={{
                ...FLOATING_CARD_STYLE,
                animation: 'sinkiCardCascade 380ms cubic-bezier(0.22, 1, 0.36, 1) 200ms both',
              }}
              className="flex items-center justify-between py-2.5 px-3 rounded-[10px] border border-[#B8F5D0]/26 hover:border-[#B8F5D0]/60 text-[13px] text-white hover:text-[#E8FFF2] transition-colors font-medium sinki-cushion-press cursor-pointer group"
            >
              <span className="truncate pr-2 drop-shadow-[0_1px_4px_rgba(0,0,0,0.9)]">
                Instagram {extractInstagramHandle(currentSocial.instagram)}
              </span>
              <ExternalLink size={12} className="shrink-0 text-white/80 group-hover:text-[#B8F5D0]" />
            </a>

            <a
              href={currentSocial.tiktok}
              target="_blank"
              rel="noopener noreferrer"
              style={{
                ...FLOATING_CARD_STYLE,
                animation: 'sinkiCardCascade 380ms cubic-bezier(0.22, 1, 0.36, 1) 240ms both',
              }}
              className="flex items-center justify-between py-2.5 px-3 rounded-[10px] border border-[#B8F5D0]/26 hover:border-[#B8F5D0]/60 text-[13px] text-white hover:text-[#E8FFF2] transition-colors font-medium sinki-cushion-press cursor-pointer group"
            >
              <span className="truncate pr-2 drop-shadow-[0_1px_4px_rgba(0,0,0,0.9)]">
                TikTok {extractTikTokHandle(currentSocial.tiktok)}
              </span>
              <ExternalLink size={12} className="shrink-0 text-white/80 group-hover:text-[#B8F5D0]" />
            </a>
          </div>

          {/* Pengaturan Efek Suara Interaksi (Sound ON/OFF) */}
          <div className="mt-4 space-y-1.5">
            <span className="font-body text-[11px] font-semibold text-[#B8F5D0] pl-1 block drop-shadow-[0_1px_4px_rgba(0,0,0,0.9)]">
              Pengaturan Suara
            </span>
            <div
              style={{
                ...FLOATING_CARD_STYLE,
                animation: 'sinkiCardCascade 380ms cubic-bezier(0.22, 1, 0.36, 1) 250ms both',
              }}
              className="p-3 rounded-[10px] border border-[#B8F5D0]/26 space-y-2.5"
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div
                    className={`w-7 h-7 rounded-[6px] flex items-center justify-center transition-colors ${
                      soundActive
                        ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/35'
                        : 'bg-black/45 text-slate-300 border border-white/15'
                    }`}
                  >
                    {soundActive ? <Volume2 size={14} /> : <VolumeX size={14} />}
                  </div>
                  <div>
                    <span className="text-[13px] font-medium text-white block leading-tight drop-shadow-[0_1px_4px_rgba(0,0,0,0.9)]">
                      Suara Interaksi
                    </span>
                    <span className="text-[10px] text-white/75 font-normal block mt-0.5 drop-shadow-[0_1px_3px_rgba(0,0,0,0.9)]">
                      {soundActive ? `Aktif (${Math.round(soundVolume * 100)}%)` : 'Suara dimatikan'}
                    </span>
                  </div>
                </div>

                {/* iOS Luxury Style Toggle Switch */}
                <button
                  type="button"
                  onClick={handleToggleSound}
                  role="switch"
                  aria-checked={soundActive}
                  className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                    soundActive ? 'bg-emerald-500' : 'bg-slate-700'
                  }`}
                  title={soundActive ? 'Matikan efek suara' : 'Aktifkan efek suara'}
                >
                  <span
                    aria-hidden="true"
                    className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow-sm ring-0 transition duration-200 ease-in-out ${
                      soundActive ? 'translate-x-4' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>

              {/* Volume Range Slider (Hanya muncul saat suara ON) */}
              {soundActive && (
                <div className="pt-2 border-t border-white/15 space-y-1.5 animate-fadeIn">
                  <div className="flex items-center justify-between text-[11px] font-body text-white/85">
                    <span className="text-white/75">Kekuatan Suara</span>
                    <span className="text-[#E8FFF2] font-semibold tabular-nums">
                      {Math.round(soundVolume * 100)}%
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="range"
                      min="10"
                      max="100"
                      step="5"
                      value={Math.round(soundVolume * 100)}
                      onChange={handleSliderChange}
                      className="w-full h-1.5 bg-black/50 rounded-lg appearance-none cursor-pointer accent-emerald-400 transition-all"
                      title="Geser untuk mengatur volume suara"
                    />
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Bottom Section */}
        <div className="relative z-10 pt-4 border-t border-white/15 mt-5 space-y-2">
          {onOpenDimensiSinki && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenDimensiSinki();
              }}
              style={{
                ...FLOATING_CARD_STYLE,
                animation: 'sinkiCardCascade 380ms cubic-bezier(0.22, 1, 0.36, 1) 280ms both',
              }}
              className="w-full flex items-center justify-between py-2.5 px-3 rounded-[10px] border border-[#B8F5D0]/45 hover:border-[#B8F5D0]/80 text-white text-[13px] font-semibold transition-all group sinki-cushion-press cursor-pointer"
            >
              <div className="flex items-center gap-2">
                <Shield size={14} className="text-[#B8F5D0] drop-shadow-[0_1px_4px_rgba(0,0,0,0.9)]" />
                <span className="drop-shadow-[0_1px_4px_rgba(0,0,0,0.9)]">Dimensi Sinki (Panel Admin)</span>
              </div>
              <ChevronRight size={14} className="text-[#E8FFF2] group-hover:translate-x-0.5 transition-transform" />
            </button>
          )}

          <p className="text-[11px] text-white/75 text-center font-normal drop-shadow-[0_1px_4px_rgba(0,0,0,0.9)]">
            SINKI Parfums • 100% Original
          </p>
        </div>

        {/* JOURNAL & ARTICLES MODAL (BACAAN TIPS & ARTIKEL) */}
        {isJournalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-xs sinki-backdrop-in">
            <div className="relative w-full max-w-md max-h-[85vh] sinki-arch-modal sinki-modal-has-backdrop border border-[#B8F5D0]/34 rounded-[14px] p-5 flex flex-col justify-between overflow-hidden font-body sinki-sheet-elevation">
              <DrawerPanelAttractionBackdrop />

              {/* Header */}
              <div className="relative z-10 flex items-center justify-between pb-3 border-b border-white/15 shrink-0 sinki-heading-anim">
                <div className="flex items-center gap-2">
                  <BookOpen size={16} className="text-[#B8F5D0]" />
                  <span className="font-heading text-[15px] sm:text-base font-bold tracking-[-0.015em] leading-[1.25] text-white drop-shadow-[0_1px_5px_rgba(0,0,0,0.9)]">
                    Panduan Aroma SINKI
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setIsJournalOpen(false);
                    setSelectedArticle(null);
                  }}
                  className="w-7 h-7 rounded-[8px] bg-black/50 border border-white/22 hover:border-[#B8F5D0]/70 flex items-center justify-center text-white/90 hover:text-white sinki-cushion-press-sm"
                >
                  <X size={15} />
                </button>
              </div>

              {/* Body */}
              <div className="relative z-10 flex-1 overflow-y-auto no-scrollbar py-3 space-y-2.5">
                {selectedArticle ? (
                  // Article Detail View
                  <div className="space-y-3 sinki-heading-anim">
                    <button
                      type="button"
                      onClick={() => setSelectedArticle(null)}
                      className="text-xs text-[#B8F5D0] font-medium hover:underline flex items-center gap-1"
                    >
                      ← Kembali ke Daftar Tips
                    </button>
                    <div>
                      <span className="text-[11px] font-medium text-[#E8FFF2] bg-black/50 border border-[#B8F5D0]/30 px-2 py-0.5 rounded-[5px] inline-block leading-tight">
                        {selectedArticle.categoryLabel}
                      </span>
                      <h3 className="font-heading text-base sm:text-[17px] font-bold text-white tracking-[-0.015em] mt-2 leading-[1.25] drop-shadow-[0_1px_5px_rgba(0,0,0,0.9)]">
                        {selectedArticle.title}
                      </h3>
                      <div className="flex items-center gap-2 text-[11px] text-white/75 mt-1">
                        <span>Oleh: {selectedArticle.author}</span>
                        <span>•</span>
                        <span>{selectedArticle.date}</span>
                      </div>
                    </div>
                    <div
                      style={FLOATING_CARD_STYLE}
                      className="p-3 rounded-[10px] border border-[#B8F5D0]/26 text-[13px] sm:text-sm text-white font-normal leading-[1.55] whitespace-pre-line"
                    >
                      {selectedArticle.content}
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setIsJournalOpen(false);
                        onClose();
                        onNavigateToCollection();
                      }}
                      className="w-full py-2.5 rounded-[10px] bg-gradient-to-r from-[#FFFFFF] via-[#E8FFF2] to-[#B8F5D0] hover:brightness-105 text-[#051a0f] font-body font-semibold text-xs sm:text-[13px] shadow-md sinki-cushion-press cursor-pointer"
                    >
                      Jelajahi Koleksi Parfum
                    </button>
                  </div>
                ) : (
                  // Article List View
                  <div className="space-y-2">
                    {articles.map((art, idx) => (
                      <div
                        key={art.id}
                        onClick={() => setSelectedArticle(art)}
                        style={{
                          ...FLOATING_CARD_STYLE,
                          animation: `sinkiCardCascade 520ms cubic-bezier(0.22, 1, 0.36, 1) ${Math.min(idx * 60, 300)}ms both`,
                          willChange: 'transform, opacity, filter',
                        }}
                        className="p-3 rounded-[10px] border border-[#B8F5D0]/26 hover:border-[#B8F5D0]/60 cursor-pointer space-y-1 group sinki-cushion-press"
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-[11px] font-medium text-[#E8FFF2] bg-black/50 border border-[#B8F5D0]/30 px-2 py-0.5 rounded-[5px] leading-tight">
                            {art.categoryLabel}
                          </span>
                          <span className="text-[11px] text-white/75">{art.readTime}</span>
                        </div>
                        <h4 className="font-heading text-[14px] font-semibold text-white tracking-[-0.015em] group-hover:text-[#E8FFF2] leading-[1.25] drop-shadow-[0_1px_4px_rgba(0,0,0,0.9)]">
                          {art.title}
                        </h4>
                        <p className="text-xs text-white/80 font-normal line-clamp-2 leading-[1.45] drop-shadow-[0_1px_3px_rgba(0,0,0,0.9)]">
                          {art.content}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};