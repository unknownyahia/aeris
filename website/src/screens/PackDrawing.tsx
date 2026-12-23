import { text } from "@/text";
import { QrCode } from "@/ui";

const [ink, soft, dark, amber] = ["#06343f", "#38555d", "#042832", "#f7b500"];
/** Height of a value in ampere-hours on the ruler beside the battery. */
const level = (ah: number) => 838 - ah * 15.6;

function PlateField({ x, y, name, value }: { x: number; y: number; name: string; value: string }) {
  return (
    <>
      <text x={x} y={y} fontSize="14" fill={soft}>
        {name}
      </text>
      <text x={x} y={y + 25} fontSize="23" fontWeight="680">
        {value}
      </text>
    </>
  );
}
/** The face of AERIS: a drone battery with its type plate, measured like a piece of metal. Only a picture. */
export function PackDrawing() {
  const p = text.battery.plate;
  return (
    <svg role="img" aria-label={text.signIn.picture} viewBox="0 0 720 940" fill={ink}>
      <defs>
        <linearGradient id="pack-body">
          <stop offset="0" stopColor="#1d6676" />
          <stop offset="0.08" stopColor="#114f5d" />
          <stop offset="0.82" stopColor="#0c424f" />
          <stop offset="1" stopColor="#072f39" />
        </linearGradient>
        <linearGradient id="pack-plate" x1="0" y1="0" x2="0.12" y2="1">
          <stop offset="0" stopColor="#fbfcfc" />
          <stop offset="0.4" stopColor="#e7eceb" />
          <stop offset="0.75" stopColor="#d5dcdb" />
          <stop offset="1" stopColor="#e6ebea" />
        </linearGradient>
        <linearGradient id="pack-handle" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor="#f4f7f6" />
          <stop offset="1" stopColor="#9daaab" />
        </linearGradient>
        <radialGradient id="pack-rivet" cx="0.35" cy="0.3" r="0.8">
          <stop offset="0" stopColor="#ffffff" />
          <stop offset="0.5" stopColor="#c5cecd" />
          <stop offset="1" stopColor="#8e9b9c" />
        </radialGradient>
      </defs>
      <ellipse cx="412" cy="852" rx="262" ry="22" fill="#021d24" />
      <path
        d="M292 122V92Q292 62 322 62H478Q508 62 508 92V122"
        fill="none"
        stroke="url(#pack-handle)"
        strokeWidth="22"
        strokeLinecap="round"
      />
      <rect x="196" y="118" width="408" height="58" rx="12" fill="#17596a" />
      <rect x="196" y="118" width="408" height="10" rx="5" fill="#2c7a8c" />
      <rect x="172" y="158" width="456" height="690" rx="26" fill="url(#pack-body)" />
      <path d="M198 159H602Q627 160 627 184V190H173V184Q173 160 198 159Z" fill="#1d6676" fillOpacity="0.7" />
      {[0, 1, 2, 3].map((i) => (
        <circle
          key={i}
          cx={222 + i * 30}
          cy="222"
          r="7.5"
          fill={i < 3 ? "#7fe0c0" : "#072f39"}
          stroke="#072f39"
          strokeWidth="2"
        />
      ))}
      <rect x="512" y="208" width="78" height="28" rx="14" fill="#072f39" />
      <circle cx="527" cy="222" r="9" fill="#2c6370" />
      <rect x="172" y="268" width="456" height="46" fill={amber} />
      <rect x="172" y="268" width="456" height="6" fill="#ffd25c" />
      <path d="M172 306H628V314H172Z" fill="#c98f00" />
      <path d="M560 268V314" stroke="#c98f00" strokeWidth="2" />
      <rect x="212" y="344" width="376" height="326" rx="5" fill={dark} />
      <rect x="208" y="338" width="376" height="326" rx="5" fill="url(#pack-plate)" />
      {[222, 570].flatMap((x) =>
        [352, 650].map((y) => (
          <circle
            key={`${x} ${y}`}
            cx={x}
            cy={y}
            r="7"
            fill="url(#pack-rivet)"
            stroke="#7d8c8e"
            strokeWidth="0.8"
          />
        )),
      )}
      <text x="236" y="404" fontSize="38" fontWeight="820" style={{ fontStretch: "122%" }}>
        HALDEN
      </text>
      <text x="236" y="430" fontSize="15" fill={soft}>
        {p.what}
      </text>
      <svg x="466" y="372" width="92" height="92">
        <QrCode value="https://aeris.example/p/7Q2M9XKD4RTV8NBH3WCE6YJF5A" size={92} label="" color={ink} />
      </svg>
      <path d="M236 484H556V602H236ZM236 543H556M396 484V602" fill="none" stroke={ink} strokeOpacity="0.3" />
      <PlateField x={250} y={505} name={p.model} value="HX-41" />
      <PlateField x={410} y={505} name={p.capacity} value="41 Ah" />
      <PlateField x={250} y={564} name={p.voltage} value="51.8 V" />
      <PlateField x={410} y={564} name={p.weight} value="14.7 kg" />
      <text x="236" y="634" fontSize="14" fill={soft}>
        {p.serial}
      </text>
      <text x="334" y="635" fontSize="20" fontWeight="700" style={{ fontFamily: "var(--font-code)" }}>
        HT-88213
      </text>
      {[0, 1, 2, 3, 4].map((i) => (
        <g key={i}>
          <path d={`M210 ${716 + i * 21}H590`} stroke={dark} strokeWidth="7" strokeLinecap="round" />
          <path d={`M210 ${720 + i * 21}H590`} stroke="#2c6370" strokeWidth="1.5" />
        </g>
      ))}
      {Array.from({ length: 42 }, (_, i) => (
        <g key={i} fill="var(--on-field-2)">
          <path
            d={`M${i % 5 ? 116 : 104} ${level(i)}H132`}
            stroke={i % 5 ? "var(--field-line)" : "var(--on-field-2)"}
            strokeWidth={i % 5 ? 1.5 : 2}
          />
          {i % 5 === 0 && i !== 35 && (
            <text x="92" y={level(i) + 5} textAnchor="end" fontSize="16">
              {i}
            </text>
          )}
        </g>
      ))}
      <path d={`M188 ${level(34) - 6}H150v12h38`} stroke={amber} strokeWidth="4" fill="none" />
      <rect x="16" y={level(34) - 25} width="126" height="50" rx="3" fill={amber} />
      <text x="79" y={level(34) + 9} textAnchor="middle" fontSize="25" fontWeight="760" fill="#2a1d00">
        34.0 Ah
      </text>
    </svg>
  );
}
