'use client';

import { motion } from 'framer-motion';
import Image from 'next/image';
import { MessageCircle, Star, CheckCircle, Phone, ArrowRight, PackageCheck } from 'lucide-react';
import { useLang, useWhatsApp } from '@/contexts/LanguageContext';
import { usePhoneProps } from '@/hooks/useIsMobile';

const fadeUp = {
  hidden: { opacity: 0, y: 30 },
  show: (i: number) => ({
    opacity: 1,
    y: 0,
    transition: { delay: i * 0.12, duration: 0.6, ease: [0.22, 1, 0.36, 1] },
  }),
};

export default function Hero() {
  const { t, lang, products } = useLang();
  const featured = products.find(({ legacyKey }) => legacyKey === 'coffeeMachine');
  const wa = useWhatsApp();
  const phoneProps = usePhoneProps();

  return (
    <section className="relative min-h-screen flex items-center overflow-hidden">
      <Image
        src="https://i.pinimg.com/1200x/5e/cc/3b/5ecc3b17b600153a33acb142c66bbc55.jpg"
        alt="Coffee machine"
        fill
        className="object-cover object-center brightness-[0.55]"
        priority
        quality={80}
      />
      {/* Layer 1: base darkness */}
      <div className="absolute inset-0 bg-black/50" />
      {/* Layer 2: directional — text side very dark, image side breathes */}
      <div className="absolute inset-0 bg-gradient-to-r from-black/90 via-black/65 to-black/20" />
      {/* Layer 3: top + bottom vignette for cinematic depth */}
      <div className="absolute inset-0 bg-gradient-to-b from-black/60 via-transparent to-black/75" />
      {/* Layer 4: cool blue-indigo atmospheric tint */}
      <div className="absolute inset-0 bg-gradient-to-br from-blue-950/50 via-transparent to-transparent" />
      {/* Layer 5: subtle grid texture */}
      <div className="absolute inset-0 bg-[linear-gradient(rgba(255,255,255,0.018)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,0.018)_1px,transparent_1px)] bg-[size:60px_60px]" />
      {/* Glows */}
      <div className="absolute top-1/4 right-1/3 w-96 h-96 bg-blue-600/25 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute bottom-1/3 right-1/5 w-56 h-56 bg-blue-800/15 rounded-full blur-3xl pointer-events-none" />

      <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-32 pb-20 lg:pt-40 lg:pb-32 w-full">
        <div className="grid lg:grid-cols-2 gap-16 items-center">
          {/* Left */}
          <div>
            <motion.div
              custom={0} initial="hidden" animate="show" variants={fadeUp}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-white/8 border border-white/15 mb-8"
            >
              <span className="w-2 h-2 rounded-full bg-green-400 animate-pulse" />
              <span className="text-white/80 text-sm font-medium">{t.hero.badge}</span>
            </motion.div>

            <motion.h1
              custom={1} initial="hidden" animate="show" variants={fadeUp}
              className="text-5xl sm:text-6xl lg:text-7xl font-black text-white leading-[0.95] tracking-tight mb-6"
            >
              {t.hero.title_line1}
              <br />
              <span className="text-transparent bg-clip-text bg-gradient-to-r from-blue-400 to-blue-600">
                {t.hero.title_line2}
              </span>
            </motion.h1>

            <motion.p
              custom={2} initial="hidden" animate="show" variants={fadeUp}
              className="text-lg text-white/70 leading-relaxed mb-8 max-w-lg"
            >
              {t.hero.subtitle}
            </motion.p>

            {/* Pickup advantage pill */}
            <motion.div
              custom={3} initial="hidden" animate="show" variants={fadeUp}
              className="inline-flex items-center gap-2.5 px-4 py-2.5 rounded-xl bg-amber-500/15 border border-amber-400/30 mb-8"
            >
              <PackageCheck className="w-4 h-4 text-amber-400 shrink-0" />
              <span className="text-amber-200 text-sm font-semibold">{t.hero.trust_home}</span>
            </motion.div>

            <motion.div
              custom={4} initial="hidden" animate="show" variants={fadeUp}
              className="flex flex-wrap gap-3 mb-12"
            >
              {/* Primary — dark navy with strong presence */}
              <a
                {...phoneProps}
                className="group flex items-center gap-2.5 bg-[#0f172a] border border-white/10 hover:border-blue-500/40 text-white px-7 py-4 rounded-xl font-bold text-sm tracking-wide shadow-xl hover:shadow-blue-900/40 hover:-translate-y-0.5 transition-all duration-200"
              >
                <Phone className="w-4 h-4 text-blue-400" />
                {t.hero.cta_call}
                <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-1 text-blue-400" />
              </a>
              {/* WhatsApp — green border style */}
              <a
                href={wa(featured?.translations[lang].waMsg)}
                target="_blank" rel="noopener noreferrer"
                className="flex items-center gap-2.5 border-2 border-white/15 hover:border-green-400/50 bg-white/[0.05] hover:bg-green-500/10 text-white px-7 py-4 rounded-xl font-semibold text-sm transition-all duration-200"
              >
                <MessageCircle className="w-5 h-5 text-green-400" />
                {t.hero.cta_wa}
              </a>
            </motion.div>

            <motion.div
              custom={5} initial="hidden" animate="show" variants={fadeUp}
              className="flex flex-wrap gap-5"
            >
              {[t.hero.trust_repairs, t.hero.trust_warranty, t.hero.trust_home].map((badge) => (
                <div key={badge} className="flex items-center gap-2 text-white/50 text-sm">
                  <CheckCircle className="w-4 h-4 text-blue-400 shrink-0" />
                  {badge}
                </div>
              ))}
            </motion.div>
          </div>

          {/* Right — Stats card */}
          <motion.div
            initial={{ opacity: 0, x: 40 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ delay: 0.4, duration: 0.8, ease: [0.22, 1, 0.36, 1] }}
            className="relative hidden lg:block"
          >
            <div className="relative rounded-3xl overflow-hidden bg-gradient-to-br from-white/[0.12] to-white/[0.04] border border-white/15 p-8 backdrop-blur-md shadow-2xl shadow-black/60">
              <div className="grid grid-cols-3 gap-4 mb-6">
                {[
                  { value: t.hero.stat_repairs, label: t.hero.stat_repairs_label },
                  { value: t.hero.stat_warranty, label: t.hero.stat_warranty_label },
                  { value: t.hero.stat_pickup, label: t.hero.stat_pickup_label },
                ].map((stat) => (
                  <div key={stat.label} className="text-center p-3 rounded-2xl bg-white/5 border border-white/[0.08]">
                    <div className="text-2xl font-black text-white mb-1">{stat.value}</div>
                    <div className="text-white/40 text-xs font-medium">{stat.label}</div>
                  </div>
                ))}
              </div>

              <div className="flex items-center justify-between p-4 rounded-2xl bg-white/5 border border-white/[0.08]">
                <div>
                  <div className="flex items-center gap-1 mb-1">
                    {[...Array(5)].map((_, i) => (
                      <Star key={i} className="w-4 h-4 fill-yellow-400 text-yellow-400" />
                    ))}
                  </div>
                  <p className="text-white/50 text-xs">{t.reviews.rating_label}</p>
                </div>
                <div className="text-right">
                  <div className="text-3xl font-black text-white">4.9</div>
                  <div className="text-white/40 text-xs">250+</div>
                </div>
              </div>

              {/* Pickup banner inside card */}
              <div className="mt-4 flex items-center gap-3 p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/20">
                <PackageCheck className="w-5 h-5 text-amber-400 shrink-0" />
                <p className="text-amber-200/80 text-xs font-medium leading-tight">{t.hero.trust_home}</p>
              </div>
            </div>

            {/* Floating pills */}
            <motion.div
              animate={{ y: [0, -8, 0] }}
              transition={{ duration: 3, repeat: Infinity, ease: 'easeInOut' }}
              className="absolute -top-4 -left-4 bg-white rounded-2xl shadow-2xl px-4 py-3 flex items-center gap-3"
            >
              <div className="w-8 h-8 rounded-xl bg-green-50 flex items-center justify-center">
                <CheckCircle className="w-4 h-4 text-green-500" />
              </div>
              <div>
                <p className="text-xs font-semibold text-gray-900">{t.hero.trust_repairs}</p>
                <p className="text-xs text-gray-400">DeLonghi Magnifica S</p>
              </div>
            </motion.div>

            <motion.div
              animate={{ y: [0, 8, 0] }}
              transition={{ duration: 4, repeat: Infinity, ease: 'easeInOut', delay: 1.5 }}
              className="absolute -bottom-4 -right-4 bg-white rounded-2xl shadow-2xl px-4 py-3 flex items-center gap-3"
            >
              <div className="w-8 h-8 rounded-xl bg-amber-50 flex items-center justify-center">
                <PackageCheck className="w-4 h-4 text-amber-500" />
              </div>
              <div>
                <p className="text-xs font-semibold text-gray-900">{t.hero.trust_home}</p>
                <p className="text-xs text-gray-400">{t.hero.trust_warranty}</p>
              </div>
            </motion.div>
          </motion.div>
        </div>
      </div>

      <motion.div
        initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 1.5 }}
        className="absolute bottom-8 left-1/2 -translate-x-1/2"
      >
        <motion.div
          animate={{ y: [0, 6, 0] }}
          transition={{ duration: 1.5, repeat: Infinity }}
          className="w-px h-8 bg-gradient-to-b from-white/30 to-transparent mx-auto"
        />
      </motion.div>
    </section>
  );
}
