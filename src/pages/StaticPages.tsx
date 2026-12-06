import { Award, HelpCircle, Mail, MapPin, Phone, ShieldCheck, Zap } from 'lucide-react';
import InstagramIcon from '../components/icons/InstagramIcon';

export function AboutPage() {
  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-10 sm:py-14 space-y-10">
      <div className="rounded-3xl bg-slate-950 text-white p-8 sm:p-12 space-y-4">
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-brand-600/20 border border-brand-500/30 text-brand-300 text-xs font-semibold">
          <Zap className="w-3.5 h-3.5" />
          <span>Flash Printz Studio · Trichy</span>
        </div>
        <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight">
          Precision Prints &amp; Custom Stickers
        </h1>
        <p className="text-sm sm:text-base text-slate-300 max-w-2xl leading-relaxed">
          Based at Oil Mill, Kattur in Tiruchirappalli, Flash Printz produces contour die-cut
          vinyl stickers, holographic rainbow decals, waterproof D2C packaging labels, and 350 GSM
          archival art prints for creators, startups, and brands across India.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="rounded-2xl bg-white border border-slate-200/80 p-6 space-y-2">
          <Award className="w-6 h-6 text-brand-600" />
          <h2 className="text-base font-bold text-slate-900">1440 DPI Eco-Solvent</h2>
          <p className="text-xs text-slate-600 leading-relaxed">
            Sharp typography, vibrant gradients, and rich blacks calibrated for durable indoor and
            outdoor decals.
          </p>
        </div>
        <div className="rounded-2xl bg-white border border-slate-200/80 p-6 space-y-2">
          <ShieldCheck className="w-6 h-6 text-emerald-600" />
          <h2 className="text-base font-bold text-slate-900">Waterproof Lamination</h2>
          <p className="text-xs text-slate-600 leading-relaxed">
            Every vinyl run is sealed in Velvet Matte, UV Gloss, or Prismatic Holographic film to
            resist rain, scratches, and sunlight.
          </p>
        </div>
        <div className="rounded-2xl bg-white border border-slate-200/80 p-6 space-y-2">
          <MapPin className="w-6 h-6 text-indigo-600" />
          <h2 className="text-base font-bold text-slate-900">Pan-India Dispatch</h2>
          <p className="text-xs text-slate-600 leading-relaxed">
            Fast 24–48 hour studio production in Trichy with rigid flat packaging and live courier
            tracking.
          </p>
        </div>
      </div>
    </div>
  );
}

export function ContactPage() {
  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-10 sm:py-14 space-y-8">
      <div className="space-y-2">
        <p className="text-xs font-semibold text-brand-700">Get in Touch</p>
        <h1 className="text-3xl font-extrabold text-slate-900 tracking-tight">
          Contact Flash Printz Studio
        </h1>
      </div>

      <div>
        <div className="rounded-3xl bg-white border border-slate-200/80 p-6 space-y-4">
          <h2 className="text-base font-bold text-slate-900">Studio Address</h2>
          <p className="text-sm text-slate-600 flex items-start gap-2.5">
            <MapPin className="w-4 h-4 text-brand-600 shrink-0 mt-1" />
            <span>Flash Printz Creative Hub, Oil Mill, Kattur, Trichy, Tamil Nadu</span>
          </p>
          <a
            href="https://wa.me/917708750906"
            target="_blank"
            rel="noopener noreferrer"
            className="text-sm text-slate-700 hover:text-brand-700 flex items-center gap-2.5 font-medium"
          >
            <Phone className="w-4 h-4 text-emerald-600" />
            <span>WhatsApp: +91 77087 50906</span>
          </a>
          <a
            href="mailto:flashprintztrichy@gmail.com"
            className="text-sm text-slate-700 hover:text-brand-700 flex items-center gap-2.5 font-medium"
          >
            <Mail className="w-4 h-4 text-indigo-600" />
            <span>flashprintztrichy@gmail.com</span>
          </a>
          <a
            href="https://www.instagram.com/flash_printz_trichy"
            target="_blank"
            rel="noopener noreferrer"
            className="text-sm text-slate-700 hover:text-pink-600 flex items-center gap-2.5 font-medium"
          >
            <InstagramIcon className="w-4 h-4 text-pink-600" />
            <span>@flash_printz_trichy</span>
          </a>
        </div>
      </div>
    </div>
  );
}

export function FaqPage() {
  const faqs = [
    {
      q: 'What file formats work best for custom die-cut stickers?',
      a: 'High-resolution PNG (300 DPI with transparent background), SVG, PDF, AI, JPG, and WEBP files all work cleanly in Custom Print Studio.',
    },
    {
      q: 'Are Flash Printz stickers waterproof and dishwasher-safe?',
      a: 'Yes. All vinyl stickers are laminated with Velvet Matte, UV Gloss, or Holographic film and resist rain, bottles, and laptop heat.',
    },
    {
      q: 'How does UPI order verification work?',
      a: 'New orders start in payment_pending (unverified) status. Share your 12-digit UTR number or payment screenshot at checkout or on WhatsApp, and our studio confirms it before printing.',
    },
    {
      q: 'How long does shipping take from Trichy?',
      a: 'Production takes 24–48 hours. Standard shipping delivers in 3–6 business days across India; Express Air delivers in 1–3 business days.',
    },
  ];

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-10 sm:py-14 space-y-6">
      <div className="space-y-2">
        <p className="text-xs font-semibold text-brand-700 inline-flex items-center gap-1.5">
          <HelpCircle className="w-3.5 h-3.5" />
          <span>Help Center</span>
        </p>
        <h1 className="text-3xl font-extrabold text-slate-900 tracking-tight">
          Frequently Asked Questions
        </h1>
      </div>

      <div className="space-y-4">
        {faqs.map((item) => (
          <div
            key={item.q}
            className="rounded-2xl bg-white border border-slate-200/80 p-5 space-y-1.5"
          >
            <h2 className="text-sm font-bold text-slate-900">{item.q}</h2>
            <p className="text-sm text-slate-600 leading-relaxed">{item.a}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
