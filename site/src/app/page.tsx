import { DeskDemo } from "@/components/DeskDemo";
import { HeroDownload, Install } from "@/components/Install";
import { GitHubStars } from "@/components/GitHubStars";
import { IPhone } from "@/components/IPhone";
import {
  CHANGELOG_URL, DEMO_URL, DOCS_URL, GITHUB_URL, PHONE_APP_URL, RELEASES_URL, TROUBLESHOOTING_URL,
} from "@/lib/site";

export default function Home() {
  return (
    <>
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-white focus:px-4 focus:py-2">
        Skip to content
      </a>
      <Nav />
      <main id="main">
        <Hero />
        <Features />
        <Toolbox />
        <Privacy />
        <section id="install" className="scroll-mt-20 bg-alu-2 py-24 sm:py-32">
          <div className="mx-auto max-w-[1200px] px-5 sm:px-8">
            <h2 className="max-w-[18ch] text-[clamp(2.2rem,4.6vw,3.6rem)] font-extrabold leading-[1] tracking-[-0.035em]">
              Set up in about two minutes.
            </h2>
            <p className="mt-5 max-w-[58ch] text-[18px] leading-relaxed text-slate">
              Download the app for your computer. Your phone needs nothing from an app store: the phone app opens in the browser and lives on your Home Screen.
            </p>
            <div className="mt-12">
              <Install />
            </div>
          </div>
        </section>
        <OpenSource />
        <Faq />
      </main>
      <Footer />
    </>
  );
}

function Logo({ className = "" }: { className?: string }) {
  // eslint-disable-next-line @next/next/no-img-element
  return <img src="/icon.png" alt="" width={32} height={32} className={`rounded-[9px] ${className}`} />;
}

function Nav() {
  return (
    <header className="sticky top-0 z-40 border-b border-transparent bg-alu/80 backdrop-blur-xl supports-[backdrop-filter]:bg-alu/70">
      <nav className="mx-auto flex h-16 max-w-[1200px] items-center justify-between px-5 sm:px-8" aria-label="Main">
        <a href="#main" className="flex items-center gap-2.5 text-[17px] font-bold tracking-[-0.02em]">
          <Logo className="h-8 w-8" />
          Desk Remote
        </a>
        <div className="flex items-center gap-1 sm:gap-2">
          <a href="#features" className="hidden rounded-lg px-3 py-2 text-[15px] font-medium text-slate hover:text-ink md:inline">Features</a>
          <a href="#privacy" className="hidden rounded-lg px-3 py-2 text-[15px] font-medium text-slate hover:text-ink md:inline">Privacy</a>
          <a href="#faq" className="hidden rounded-lg px-3 py-2 text-[15px] font-medium text-slate hover:text-ink md:inline">Questions</a>
          <a href={GITHUB_URL} className="flex items-center gap-2 rounded-lg px-3 py-2 text-[15px] font-medium text-slate hover:text-ink" aria-label="Desk Remote on GitHub">
            <GitHubMark className="h-5 w-5" />
            <span className="hidden sm:inline">GitHub</span>
          </a>
          <a href="#install" className="ml-1 inline-flex h-10 items-center rounded-[12px] bg-ink px-4 text-[15px] font-semibold text-white hover:bg-[#25313f]">
            Download
          </a>
        </div>
      </nav>
    </header>
  );
}

function Hero() {
  return (
    <section className="mx-auto grid max-w-[1200px] items-center gap-12 px-5 pb-20 pt-10 sm:px-8 sm:pt-16 lg:grid-cols-[0.85fr_1.15fr] lg:gap-14 lg:pb-28">
      <div>
        <h1 className="text-[clamp(3rem,6.4vw,5.4rem)] font-extrabold leading-[0.93] tracking-[-0.045em]">
          <span className="lg:block">Your phone</span> <span className="lg:block">is the</span> <span className="lg:block">trackpad.</span>
        </h1>
        <p className="mt-7 max-w-[40ch] text-[19px] leading-relaxed text-slate">
          Desk Remote turns your iPhone or Android phone into a trackpad, keyboard and media remote for your Mac or Windows PC. Free, open source, and no account.
        </p>
        <div className="mt-9">
          <HeroDownload />
        </div>
        <p className="mt-6 text-[15px] text-slate">
          For macOS 14+ and Windows 10 and 11. Works with any iPhone or Android phone.
        </p>
      </div>
      <DeskDemo />
    </section>
  );
}

function Phone({ src, alt, className = "", light = false }: { src: string; alt: string; className?: string; light?: boolean }) {
  return (
    <IPhone status={light ? "light" : "dark"} className={className} shadow="shadow-[0_40px_70px_-30px_rgb(22_32_43/0.6)]">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src} alt={alt} width={880} height={1912} loading="lazy" className="block h-auto w-full" />
    </IPhone>
  );
}

const ROWS = [
  {
    id: "trackpad",
    title: "A trackpad that keeps up with you.",
    body: "Your phone connects straight to your computer, so the pointer follows your finger without the lag you'd expect from a remote.",
    points: [
      "Tap to click, two fingers to scroll and right-click, pinch to zoom",
      "Three-finger swipes for Spaces and Mission Control, or desktops and Task View on Windows",
      "Full-screen mode that rotates for holding the phone sideways",
      "Air mouse: point the phone and the pointer follows",
    ],
    shot: "/screens/trackpad.jpg",
    alt: "The Trackpad tab with its gesture guide",
  },
  {
    id: "keyboard",
    title: "Type with the keyboard you already know.",
    body: "It's your phone's own keyboard, so every language, autocorrect and dictation just work. The keys a phone doesn't have are one tap away.",
    points: [
      "Esc, Tab, arrows, F1 to F12, Home, End and Page keys",
      "Modifiers that stay down for the next key, or until you tap again",
      "28 shortcuts built in, plus buttons for your own",
      "Ctrl, Alt and Win on a PC, with your Mac shortcuts translated",
    ],
    shot: "/screens/keyboard.jpg",
    alt: "The Keyboard tab with special keys and shortcuts",
  },
  {
    id: "media",
    title: "Pause the film without hunting for the mouse.",
    body: "The Media tab knows what's playing and picks the right controls for it, whether that's YouTube in a browser or Spotify in the background.",
    points: [
      "Play, pause, skip ten seconds, next and previous",
      "A real volume slider, plus screen brightness",
      "Made-to-fit controls for YouTube, Netflix, Disney+, Prime Video, VLC, IINA, Music and Spotify",
    ],
    shot: "/screens/media.jpg",
    alt: "The Media tab showing the current track and controls",
  },
] as const;

function Features() {
  return (
    <section id="features" className="scroll-mt-16 bg-alu-2 py-24 sm:py-32">
      <div className="mx-auto max-w-[1200px] px-5 sm:px-8">
        <h2 className="max-w-[20ch] text-[clamp(2.2rem,4.6vw,3.6rem)] font-extrabold leading-[1] tracking-[-0.035em]">
          Everything you reach across the desk for.
        </h2>
        <div className="mt-20 space-y-28 sm:space-y-36">
          {ROWS.map((r, i) => (
            <article key={r.id} className={`grid items-center gap-12 md:grid-cols-2 md:gap-16 ${i % 2 ? "md:[&>*:first-child]:order-2" : ""}`}>
              <div className="mx-auto w-full max-w-[330px]">
                <Phone src={r.shot} alt={r.alt} />
              </div>
              <div className="max-w-[46ch]">
                <h3 className="text-[clamp(1.75rem,3vw,2.4rem)] font-bold leading-[1.08] tracking-[-0.03em]">{r.title}</h3>
                <p className="mt-5 text-[18px] leading-relaxed text-slate">{r.body}</p>
                <ul className="mt-7 space-y-3 text-[16px] leading-snug">
                  {r.points.map((p) => (
                    <li key={p} className="flex gap-3">
                      <svg viewBox="0 0 20 20" className="mt-[3px] h-[18px] w-[18px] shrink-0 fill-none stroke-signal" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="m5 10.5 3.2 3L15 6.5" /></svg>
                      {p}
                    </li>
                  ))}
                </ul>
              </div>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}

const TOOLS = [
  ["Apps", "See what's running with real icons. Tap to switch, hold to hide or quit, and keep favourites a tap away."],
  ["Screen Peek", "A live view of the screen from across the room. Tap the picture to move the pointer there."],
  ["Presenter", "Huge next and previous buttons, a timer and a black-screen button for when you want the room's attention."],
  ["Browser", "Back, forward, tabs, the address bar, zoom and find, without touching the computer."],
  ["Clipboard", "Send text and photos from the phone to the computer, or the other way round."],
  ["Snippets", "Saved text, like your email address or a reply you send often, typed for you in one tap."],
  ["Power", "Lock, sleep, restart or shut down. The last three ask first."],
  ["Your look", "Light or dark, seven accent colours, eleven backgrounds, or a photo of your own."],
] as const;

function Toolbox() {
  return (
    <section className="py-24 sm:py-32">
      <div className="mx-auto grid max-w-[1200px] gap-16 px-5 sm:px-8 lg:grid-cols-[1fr_1.1fr] lg:gap-20">
        <div>
          <h2 className="max-w-[16ch] text-[clamp(2rem,4vw,3rem)] font-extrabold leading-[1.02] tracking-[-0.035em]">
            And the rest of the toolbox.
          </h2>
          <dl className="mt-12 grid gap-x-10 gap-y-8 sm:grid-cols-2">
            {TOOLS.map(([t, d]) => (
              <div key={t}>
                <dt className="text-[17px] font-bold tracking-[-0.01em]">{t}</dt>
                <dd className="mt-1.5 text-[15.5px] leading-relaxed text-slate">{d}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-12 text-[16px] text-slate">
            Want to poke around first?{" "}
            <a href={DEMO_URL} className="font-semibold text-signal-ink underline decoration-2 underline-offset-4">Open the demo on your phone</a>
            . It simulates a computer so you can try every tab.
          </p>
        </div>
        <div className="relative mx-auto flex h-[520px] w-full max-w-[520px] items-start justify-center sm:h-[600px]">
          <Phone src="/screens/apps.jpg" alt="The Apps tab" className="absolute left-0 top-10 w-[46%] -rotate-[5deg]" />
          <Phone src="/screens/peek.jpg" alt="Screen Peek" className="absolute right-0 top-0 w-[46%] rotate-[4deg]" />
          <Phone light src="/screens/settings.jpg" alt="Themes and backgrounds in Settings" className="absolute left-1/2 top-[30%] z-10 w-[48%] -translate-x-1/2" />
        </div>
      </div>
    </section>
  );
}

function Privacy() {
  return (
    <section id="privacy" className="scroll-mt-16 bg-ink py-24 text-white sm:py-32">
      <div className="mx-auto grid max-w-[1200px] items-center gap-16 px-5 sm:px-8 lg:grid-cols-[1fr_1fr]">
        <div>
          <h2 className="max-w-[17ch] text-[clamp(2.2rem,4.6vw,3.6rem)] font-extrabold leading-[1] tracking-[-0.035em]">
            What you type goes straight to your computer.
          </h2>
          <div className="mt-8 max-w-[52ch] space-y-5 text-[17.5px] leading-relaxed text-white/75">
            <p>
              Your phone and computer pair once, with a QR code that holds a secret only those two devices know. After that they talk directly and encrypted, on the same Wi-Fi or across the internet.
            </p>
            <p>
              A small relay helps them find each other the first moment, and even that conversation is encrypted. There&apos;s no account to make, nothing is stored in a cloud, and nobody is tracking you.
            </p>
          </div>
        </div>
        <ConnectionDiagram />
      </div>
    </section>
  );
}

function ConnectionDiagram() {
  return (
    <figure className="mx-auto w-full max-w-[540px]">
      <svg viewBox="0 0 540 330" className="w-full" role="img" aria-labelledby="diagram-title">
        <title id="diagram-title">The phone connects directly to the computer. A relay only introduces them, with encrypted setup messages.</title>
        {/* relay */}
        <rect x="200" y="14" width="140" height="56" rx="16" fill="none" stroke="rgb(255 255 255 / 0.35)" strokeWidth="1.5" />
        <text x="270" y="47" textAnchor="middle" fill="rgb(255 255 255 / 0.75)" fontSize="15" fontWeight="600">Relay</text>
        <path d="M200 50 C 140 60, 110 110, 100 150" fill="none" stroke="rgb(255 255 255 / 0.35)" strokeWidth="1.5" strokeDasharray="5 6" />
        <path d="M340 50 C 400 60, 430 110, 440 150" fill="none" stroke="rgb(255 255 255 / 0.35)" strokeWidth="1.5" strokeDasharray="5 6" />
        <text x="270" y="100" textAnchor="middle" fill="rgb(255 255 255 / 0.5)" fontSize="13">Introductions only, encrypted</text>
        {/* phone */}
        <rect x="62" y="160" width="76" height="140" rx="16" fill="#1f2a36" stroke="rgb(255 255 255 / 0.25)" strokeWidth="1.5" />
        <rect x="72" y="176" width="56" height="96" rx="7" fill="#273443" />
        <circle cx="100" cy="286" r="4" fill="rgb(255 255 255 / 0.3)" />
        {/* computer */}
        <rect x="372" y="168" width="136" height="90" rx="10" fill="#1f2a36" stroke="rgb(255 255 255 / 0.25)" strokeWidth="1.5" />
        <rect x="382" y="178" width="116" height="70" rx="5" fill="#273443" />
        <path d="M425 258h30l6 26h-42z" fill="#1f2a36" stroke="rgb(255 255 255 / 0.25)" strokeWidth="1.5" />
        {/* direct line */}
        <path d="M146 228 H 364" stroke="#0a84ff" strokeWidth="5" strokeLinecap="round" />
        <path d="M146 228 H 364" stroke="#7cc0ff" strokeWidth="5" strokeLinecap="round" strokeDasharray="2 22" className="motion-safe:animate-[dash_1.6s_linear_infinite]" />
        <rect x="200" y="246" width="110" height="30" rx="15" fill="#0a84ff" fillOpacity="0.16" />
        <text x="255" y="266" textAnchor="middle" fill="#9fd0ff" fontSize="13" fontWeight="600">Your input</text>
      </svg>
      <style>{`@keyframes dash { to { stroke-dashoffset: -24; } }`}</style>
    </figure>
  );
}

function OpenSource() {
  return (
    <section className="py-24 sm:py-32">
      <div className="mx-auto grid max-w-[1200px] gap-10 px-5 sm:px-8 lg:grid-cols-[1.2fr_1fr] lg:items-end">
        <div>
          <h2 className="max-w-[16ch] text-[clamp(2.2rem,4.6vw,3.6rem)] font-extrabold leading-[1] tracking-[-0.035em]">
            Free, and every line is open.
          </h2>
          <p className="mt-6 max-w-[54ch] text-[18px] leading-relaxed text-slate">
            No ads, no subscription, no paid tier waiting later. The code is MIT licensed on GitHub, so you can read exactly what runs on your computer, build it yourself, or help make it better.
          </p>
        </div>
        <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap lg:justify-end">
          <a href={GITHUB_URL} className="inline-flex h-12 items-center justify-center gap-2.5 rounded-[14px] bg-ink px-5 text-[16px] font-semibold text-white hover:bg-[#25313f]">
            <GitHubMark className="h-5 w-5" />
            View on GitHub
            <GitHubStars />
          </a>
          <a href={CHANGELOG_URL} className="inline-flex h-12 items-center justify-center rounded-[14px] px-5 text-[16px] font-semibold ring-1 ring-line hover:bg-alu-2">
            What&apos;s new
          </a>
        </div>
      </div>
    </section>
  );
}

const FAQ = [
  ["Is it really free?", "Yes. There are no ads, accounts or paid features, and the code is open source under the MIT license."],
  ["Why does macOS ask me to click Open Anyway?", "Apple only skips that check for apps notarized through a paid developer account, and Desk Remote is free. You confirm it once in System Settings, Privacy & Security. The one-line Terminal install avoids the prompt, and checks every file against the published checksums."],
  ["Does it work when I'm away from home?", "Usually. Your phone connects directly to your computer over the internet when the networks allow it. A few strict office or mobile networks block direct connections; on the same Wi-Fi, Local mode still works."],
  ["Why isn't the phone app in the App Store?", "It doesn't need to be. It's a web app you add to your Home Screen, where it opens full screen with its own icon and updates itself."],
  ["Does it work with Linux?", "Not yet. Desk Remote supports macOS 14 or later and Windows 10 and 11."],
  ["Something isn't working. Where do I get help?", "The troubleshooting guide covers the common problems. If yours isn't there, open an issue on GitHub and include what you see in Open Log from the app's menu."],
] as const;

function Faq() {
  return (
    <section id="faq" className="scroll-mt-16 border-t border-line py-24 sm:py-32">
      <div className="mx-auto grid max-w-[1200px] gap-12 px-5 sm:px-8 lg:grid-cols-[0.8fr_1.2fr]">
        <div>
          <h2 className="text-[clamp(2rem,4vw,3rem)] font-extrabold leading-[1.02] tracking-[-0.035em]">Questions</h2>
          <p className="mt-5 max-w-[34ch] text-[16px] leading-relaxed text-slate">
            More in the <a href={DOCS_URL} className="font-semibold text-signal-ink underline decoration-2 underline-offset-4">documentation</a> and the{" "}
            <a href={TROUBLESHOOTING_URL} className="font-semibold text-signal-ink underline decoration-2 underline-offset-4">troubleshooting guide</a>.
          </p>
        </div>
        <div className="divide-y divide-line border-y border-line">
          {FAQ.map(([q, a]) => (
            <details key={q} className="group py-5">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-6 text-[18px] font-semibold tracking-[-0.01em] [&::-webkit-details-marker]:hidden">
                {q}
                <svg viewBox="0 0 20 20" className="h-5 w-5 shrink-0 fill-none stroke-slate transition-transform duration-200 group-open:rotate-45" strokeWidth="2" strokeLinecap="round" aria-hidden><path d="M10 4v12M4 10h12" /></svg>
              </summary>
              <p className="mt-3 max-w-[62ch] text-[16.5px] leading-relaxed text-slate">{a}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}

function Footer() {
  return (
    <footer className="felt rounded-t-[32px] text-white">
      <div className="relative z-10 mx-auto max-w-[1200px] px-5 py-16 sm:px-8">
        <div className="flex flex-col justify-between gap-10 md:flex-row">
          <div>
            <div className="flex items-center gap-3 text-[20px] font-bold tracking-[-0.02em]">
              <Logo className="h-9 w-9" />
              Desk Remote
            </div>
            <p className="mt-3 text-white/70">Made by ChromaDiv for MyMacLab.com.</p>
          </div>
          <div className="grid grid-cols-2 gap-x-14 gap-y-3 text-[15px] sm:grid-cols-3">
            <a className="text-white/80 hover:text-white" href="#install">Download</a>
            <a className="text-white/80 hover:text-white" href={PHONE_APP_URL}>Phone app</a>
            <a className="text-white/80 hover:text-white" href={DEMO_URL}>Demo</a>
            <a className="text-white/80 hover:text-white" href={GITHUB_URL}>GitHub</a>
            <a className="text-white/80 hover:text-white" href={RELEASES_URL}>Releases</a>
            <a className="text-white/80 hover:text-white" href={DOCS_URL}>Documentation</a>
          </div>
        </div>
        <p className="mt-14 text-[13.5px] text-white/55">© 2026 ChromaDiv. Desk Remote is open source under the MIT license.</p>
      </div>
    </footer>
  );
}

function GitHubMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 16 16" className={className} fill="currentColor" aria-hidden>
      <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0 0 16 8c0-4.42-3.58-8-8-8z" />
    </svg>
  );
}
