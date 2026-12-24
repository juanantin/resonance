// Gold line icons used across the interface (one stroke weight, rounded ends).

const P: Record<string, string> = {
  home: "M4 11l8-6 8 6M6 9.5V20h12V9.5M10 20v-5h4v5",
  eye: "M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12zM12 9a3 3 0 100 6 3 3 0 000-6z",
  race: "M3 15c0-2.2 4-4 9-4s9 1.8 9 4-4 4-9 4-9-1.8-9-4zM12 15V3.5l6 2.6-6 2.6M7.5 18.4l3-.4",
  coins: "M5 7c0-1.4 3.1-2.5 7-2.5S19 5.6 19 7s-3.1 2.5-7 2.5S5 8.4 5 7zM5 7v4c0 1.4 3.1 2.5 7 2.5s7-1.1 7-2.5V7M5 11v4c0 1.4 3.1 2.5 7 2.5s7-1.1 7-2.5v-4M5 15v2.5C5 18.9 8.1 20 12 20s7-1.1 7-2.5V15",
  wave: "M2.5 12h2.5l2-5 3 11 3-14 3 11 2-3h3",
  core: "M10 17.5V7l2-1.6L14 7v10.5M12 5.4V2.5M10 10h4M10 13h4M3.5 18.5c0-1.4 3.8-2.5 8.5-2.5s8.5 1.1 8.5 2.5S16.7 21 12 21s-8.5-1.1-8.5-2.5z",
  tower: "M8 21V9l4-3 4 3v12M5 21h14M10.5 12h3M10.5 15h3M10.5 18h3M12 6V3",
  cube: "M12 3l8 4.5v9L12 21l-8-4.5v-9zM4 7.5l8 4.5 8-4.5M12 12v9",
  ring: "M3 12c0-2.2 4-4 9-4s9 1.8 9 4-4 4-9 4-9-1.8-9-4zM8 12a4 4 0 108 0 4 4 0 10-8 0",
  moon: "M20 14.5A8 8 0 119.5 4a6.5 6.5 0 0010.5 10.5z",
  sun: "M12 8a4 4 0 100 8 4 4 0 000-8zM12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9L7 7M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1",
  wallet: "M4 7.5A2.5 2.5 0 016.5 5H18v3M4 7.5V17a2 2 0 002 2h13a1 1 0 001-1v-9a1 1 0 00-1-1H6.5A2.5 2.5 0 014 7.5zM16 13.5h.5",
  ext: "M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 01-1 1H5a1 1 0 01-1-1V7a1 1 0 011-1h5",
  chevron: "M9 6l6 6-6 6",
  plus: "M12 5v14M5 12h14",
  spark: "M12 3c.6 4.2 1.8 5.4 6 6-4.2.6-5.4 1.8-6 6-.6-4.2-1.8-5.4-6-6 4.2-.6 5.4-1.8 6-6z",
  comet: "M14.5 9.5a3 3 0 106 0 3 3 0 10-6 0zM15 11.5L4 20M13.8 8L6 13.5M18.3 13L12 19",
  floor: "M6 21h12M8 21v-8h8v8M12 10V3M9 6l3-3 3 3",
  bars: "M5 19v-4M10 19v-8M15 19V7M20 19V4",
  gear: "M12 9a3 3 0 100 6 3 3 0 000-6zM19.4 13.5l1.6 1-1.5 2.6-1.8-.6a7 7 0 01-1.7 1l-.4 1.9h-3l-.4-1.9a7 7 0 01-1.7-1l-1.8.6-1.5-2.6 1.6-1a7 7 0 010-2l-1.6-1 1.5-2.6 1.8.6a7 7 0 011.7-1L10.5 4h3l.4 1.9a7 7 0 011.7 1l1.8-.6 1.5 2.6-1.6 1a7 7 0 010 2z",
  share: "M8 12l8-5M8 12l8 5M6 12a2 2 0 100 .01M18 6a2 2 0 100 .01M18 18a2 2 0 100 .01",
  close: "M6 6l12 12M18 6L6 18",
};

export default function Icon({ name, size = 22, stroke = 1.3 }: { name: keyof typeof P | string; size?: number; stroke?: number }) {
  return (
    <svg className="ico" viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth={stroke} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={P[name] ?? P.spark} />
    </svg>
  );
}
