import path from "node:path";
import React from "react";
import { Document, Font, Page, StyleSheet, Text, View, Link } from "@react-pdf/renderer";
import type { BriefData } from "./brief-data";
import { clip } from "./brief-data";
import { fmtInr, fmtInt, fmtPct, fmtDate } from "../format";

const F = (f: string) => path.join(process.cwd(), "public", "fonts", f);
let registered = false;
function registerFonts() {
  if (registered) return;
  Font.register({ family: "Bricolage", fonts: [{ src: F("Bricolage-Regular.ttf"), fontWeight: 400 }, { src: F("Bricolage-SemiBold.ttf"), fontWeight: 600 }, { src: F("Bricolage-Bold.ttf"), fontWeight: 700 }] });
  Font.register({ family: "BricolageCond", src: F("Bricolage-CondBold.ttf") });
  Font.register({ family: "Plex", fonts: [{ src: F("IBMPlexMono-Regular.ttf"), fontWeight: 400 }, { src: F("IBMPlexMono-Medium.ttf"), fontWeight: 500 }] });
  Font.registerHyphenationCallback((w) => [w]);
  registered = true;
}

const C = { canvas: "#efeee8", paper: "#fbfaf6", ink: "#1a1b18", ink2: "#45463f", ink3: "#7b7c72", rule: "#d6d4c8", lime: "#c8f03c", limeDeep: "#6e8f00", limeWash: "#eef9c8", coral: "#f2593a", coralWash: "#fde4dc", amberWash: "#fbefd7", blue: "#2e72c9" };
const W = 960, H = 540;
const s = StyleSheet.create({
  page: { backgroundColor: C.paper, fontFamily: "Bricolage", color: C.ink, paddingHorizontal: 30, paddingTop: 22, paddingBottom: 26, fontSize: 8 },
  head: { flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between", borderBottomWidth: 1.2, borderBottomColor: C.ink, paddingBottom: 8, marginBottom: 10 },
  kicker: { fontFamily: "Plex", fontSize: 7.5, color: C.ink3, marginBottom: 2 },
  title: { fontFamily: "BricolageCond", fontSize: 30, lineHeight: 1, letterSpacing: -0.5 },
  tag: { backgroundColor: C.lime, paddingHorizontal: 5, paddingVertical: 2, fontFamily: "Plex", fontSize: 7, fontWeight: 500 },
  h: { fontSize: 9.5, fontWeight: 700, marginBottom: 4 },
  p: { fontSize: 7.8, lineHeight: 1.35, color: C.ink2 },
  mono: { fontFamily: "Plex" },
  box: { borderWidth: 0.8, borderColor: C.rule, borderRadius: 3, padding: 7, backgroundColor: "#ffffff" },
  foot: { position: "absolute", bottom: 10, left: 30, right: 30, flexDirection: "row", justifyContent: "space-between", fontFamily: "Plex", fontSize: 6.3, color: C.ink3 },
  th: { fontFamily: "Plex", fontSize: 6.5, color: C.ink3, paddingVertical: 3, paddingRight: 4 },
  td: { fontSize: 7.2, lineHeight: 1.3, paddingVertical: 3.5, paddingRight: 5 },
});

const Tag = ({ t, bg = C.lime, color = C.ink }: { t: string; bg?: string; color?: string }) => <Text style={[s.tag, { backgroundColor: bg, color }]}>{t}</Text>;
const KV = ({ k, v, strong }: { k: string; v: string; strong?: boolean }) => (
  <View style={{ flexDirection: "row", justifyContent: "space-between", paddingVertical: 1.6, borderBottomWidth: 0.4, borderBottomColor: C.rule }}>
    <Text style={{ fontSize: 7.1, color: C.ink2, flex: 1, paddingRight: 4 }}>{k}</Text><Text style={[s.mono, { fontSize: 7.1, fontWeight: strong ? 500 : 400, textAlign: "right" }]}>{v}</Text>
  </View>
);
const Footer = ({ n, d }: { n: number; d: BriefData }) => (
  <View style={s.foot} fixed>
    <Text>RALLY · CampusFest growth strategy · {d.forecast.scenario.city} · slide {n} of 3</Text>
    <Text>Observed = CampusFest 2025 synthetic dataset (end of {d.forecast.benchmark.asOf}). Assumption = user-entered. Projection = model. Generated {d.generatedAt} IST.</Text>
  </View>
);
const Header = ({ n, title, sub, d }: { n: number; title: string; sub: string; d: BriefData }) => (
  <View style={s.head}>
    <View>
      <Text style={s.kicker}>{String(n).padStart(2, "0")} / 03 · {d.forecast.scenario.festival_name} · {d.forecast.scenario.city}</Text>
      <Text style={s.title}>{title}</Text>
      <Text style={[s.p, { marginTop: 3, fontSize: 8.5, color: C.ink }]}>{sub}</Text>
    </View>
    <View style={{ alignItems: "flex-end" }}>
      <Text style={{ fontFamily: "BricolageCond", fontSize: 16 }}>RALLY</Text>
      <Text style={[s.mono, { fontSize: 6.5, color: C.ink3 }]}>Turn attention into attendance.</Text>
    </View>
  </View>
);

// ------------------------------------------------------------------ slide 1
function Slide1({ d }: { d: BriefData }) {
  const f = d.forecast, b = f.benchmark, sc = f.scenario;
  const cap = sc.venue_capacity_unique;
  const p = Object.fromEntries(f.params.map((x) => [x.key, x]));
  const funnelRows: [string, string, string, string][] = [
    ["Marketing budget", fmtInr(b.spend), fmtInr(f.base.budget), fmtInr(f.stretch.budget)],
    ["Impressions (event count)", fmtInt(b.impressions), fmtInt(f.base.impressions_implied), fmtInt(f.stretch.impressions_implied)],
    ["Clicks (event count)", fmtInt(b.clicks), fmtInt(f.base.clicks_implied), fmtInt(f.stretch.clicks_implied)],
    ["Identified external people", fmtInt(b.identified), fmtInt(f.base.identified_needed), fmtInt(f.stretch.identified_needed)],
    ["Registrations (distinct people)", fmtInt(b.registrants), fmtInt(f.base.registrations), fmtInt(f.stretch.registrations)],
    ["Verified external attendees", fmtInt(b.attendees), fmtInt(f.base.attendees), fmtInt(f.stretch.attendees)],
    ["Cost per registration", fmtInr(b.cost_per_registration), fmtInr(f.base.cost_per_registration), fmtInr(f.stretch.cost_per_registration)],
    ["Cost per verified attendee", fmtInr(b.cost_per_attendee), fmtInr(f.base.cost_per_attendee), fmtInr(f.stretch.cost_per_attendee)],
  ];
  const uplift = Math.round(((f.stretch.attendees - b.attendees) / Math.max(1, b.attendees)) * 100);
  return (
    <Page size={[W, H]} style={s.page}>
      <View style={{ height: H - 48, overflow: "hidden" }}>
      <Header n={1} d={d} title="How high can you aim?" sub={`Objective: maximise distinct verified external attendees at ${sc.festival_name}${sc.festival_start ? ` (${fmtDate(sc.festival_start)}–${fmtDate(sc.festival_end, "long")})` : ""}.`} />
      <View style={{ position: "absolute", top: 24, right: 150, alignItems: "flex-end" }}>
        <Text style={[s.mono, { fontSize: 6.5, color: C.ink3 }]}>Prepared by</Text>
        <Text style={{ fontSize: 11, fontWeight: 700 }}>{sc.presenter_name || "Add your name in RALLY → Strategy Brief"}</Text>
      </View>
      <View style={{ flexDirection: "row", gap: 12, flexGrow: 1 }}>
        {/* city + audiences */}
        <View style={{ width: 262, gap: 8 }}>
          <View style={s.box}>
            <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 4 }}><Text style={s.h}>Why {sc.city}</Text><Tag t="sourced" bg={C.limeWash} color={C.limeDeep} /></View>
            {sc.city_sources.slice(0, 4).map((x, i) => <Text key={i} style={[s.p, { marginBottom: 2.5 }]}><Text style={[s.mono, { color: C.ink }]}>[{i + 1}] </Text>{clip(x.fact, 150)}</Text>)}
            <View style={{ marginTop: 2, borderTopWidth: 0.4, borderTopColor: C.rule, paddingTop: 2.5 }}>
              {sc.city_sources.slice(0, 4).map((x, i) => <Link key={i} src={x.url} style={{ fontFamily: "Plex", fontSize: 5.4, color: C.blue, textDecoration: "none", marginBottom: 1 }}>[{i + 1}] {clip(x.title, 62)}</Link>)}
            </View>
          </View>
          <View style={[s.box, { flexGrow: 1 }]}>
            <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 3 }}><Text style={s.h}>Target audiences</Text><Tag t="sizes = assumptions" bg={C.amberWash} color="#7a4f0a" /></View>
            {[...sc.audiences].sort((a, z) => a.priority - z.priority).slice(0, 5).map((a) => (
              <View key={a.key} style={{ flexDirection: "row", gap: 5, paddingVertical: 2.4, borderBottomWidth: 0.4, borderBottomColor: C.rule }}>
                <Text style={[s.mono, { fontSize: 7, width: 10, color: a.priority <= 2 ? C.ink : C.ink3 }]}>{a.priority}</Text>
                <View style={{ flex: 1 }}>
                  <View style={{ flexDirection: "row", justifyContent: "space-between" }}><Text style={{ fontSize: 7.3, fontWeight: 600, width: 170 }}>{clip(a.name, 62)}</Text><Text style={[s.mono, { fontSize: 7 }]}>{a.size_assumption ? fmtInt(a.size_assumption) : "not sized"}</Text></View>
                  <Text style={[s.p, { fontSize: 6.6 }]}>{clip(a.why, 105)}</Text>
                </View>
              </View>
            ))}
          </View>
        </View>
        {/* funnel model */}
        <View style={{ flex: 1, gap: 8 }}>
          <View style={s.box}>
            <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 2 }}><Text style={s.h}>Funnel model: reach → registrations → attendees</Text>
              <View style={{ flexDirection: "row", gap: 3 }}><Tag t="observed 2025" bg={C.canvas} color={C.ink2} /><Tag t="projection" /></View></View>
            <View style={{ flexDirection: "row", borderBottomWidth: 0.8, borderBottomColor: C.ink }}>
              <Text style={[s.th, { flex: 1.6 }]}>Stage</Text><Text style={[s.th, { flex: 1, textAlign: "right" }]}>2025 observed</Text><Text style={[s.th, { flex: 1, textAlign: "right" }]}>Base case</Text><Text style={[s.th, { flex: 1, textAlign: "right" }]}>Stretch</Text>
            </View>
            {funnelRows.map(([k, a, b2, c], i) => (
              <View key={k} style={{ flexDirection: "row", borderBottomWidth: 0.4, borderBottomColor: C.rule, backgroundColor: i === 5 ? C.limeWash : undefined }}>
                <Text style={[s.td, { flex: 1.6, fontWeight: i === 5 ? 700 : 400 }]}>{k}</Text>
                <Text style={[s.td, s.mono, { flex: 1, textAlign: "right", color: C.ink2 }]}>{a}</Text>
                <Text style={[s.td, s.mono, { flex: 1, textAlign: "right" }]}>{b2}</Text>
                <Text style={[s.td, s.mono, { flex: 1, textAlign: "right", fontWeight: 500 }]}>{c}</Text>
              </View>
            ))}
            <Text style={[s.p, { fontSize: 6.5, marginTop: 3 }]}>Impressions and clicks are scaled with 2025 ratios per registrant; they are event counts, not people. Identified people needed = registrations ÷ the identified→registered rate.</Text>
          </View>
          <View style={{ flexDirection: "row", gap: 8, flexGrow: 1 }}>
            <View style={[s.box, { flex: 1 }]}>
              <Text style={s.h}>Conversion & cost assumptions</Text>
              <KV k="Cost per registration" v={`${fmtInr(p.cpr?.value, { decimals: true })} · ${p.cpr?.source}`} />
              <KV k="Registered → verified" v={`${fmtPct(p.show?.value)} · ${p.show?.source}`} />
              <KV k="Walk-in uplift" v={`${fmtPct(p.walk?.value)} · ${p.walk?.source}`} />
              <KV k="Identified → registered" v={`${fmtPct(p.idreg?.value)} · ${p.idreg?.source}`} />
              <KV k="Stretch show-up lift" v={`+${((p.uplift?.value ?? 0) * 100).toFixed(0)} pts · assumption`} />
              <KV k="Base budget" v={`${fmtInr(f.base.budget)} · assumption`} />
              <KV k="Funded experiment budget" v={`${fmtInr(f.experiments_net.budget)} · assumption`} />
              <KV k="Experiments, net of overlap" v={`+${fmtInt(f.experiments_net.registrations)} reg · +${fmtInt(f.experiments_net.attendees)} att`} />
            </View>
            <View style={[s.box, { flex: 1, backgroundColor: cap ? "#ffffff" : C.amberWash, borderColor: cap ? C.rule : "#e9a23b" }]}>
              <Text style={s.h}>Capacity constraint</Text>
              {cap ? (
                <>
                  <Text style={s.p}>Venue capacity entered as an assumption: <Text style={[s.mono, { color: C.ink }]}>{fmtInt(cap)}</Text> unique attendees.</Text>
                  <Text style={[s.p, { marginTop: 3 }]}>Stretch uses {fmtPct(f.stretch.capacity_utilisation)} of capacity{f.stretch.capped ? ". Capacity, not demand, binds the stretch" : ""}.</Text>
                </>
              ) : (
                <Text style={s.p}>The source data has no venue capacity field, and none has been entered. The stretch needs a venue that admits at least <Text style={[s.mono, { color: C.ink }]}>{fmtInt(f.stretch.attendees)}</Text> unique people across both days. Confirm before committing.</Text>
              )}
            </View>
          </View>
        </View>
        {/* targets */}
        <View style={{ width: 210, gap: 8 }}>
          <View style={[s.box, { backgroundColor: C.canvas }]}>
            <Text style={[s.mono, { fontSize: 6.8, color: C.ink3 }]}>2025 benchmark · observed</Text>
            <Text style={{ fontFamily: "BricolageCond", fontSize: 26 }}>{fmtInt(b.attendees)}</Text>
            <Text style={s.p}>verified attendees from {fmtInt(b.registrants)} registrants · {fmtPct(b.show_rate)} show-up · {fmtInr(b.spend)} net spend</Text>
          </View>
          <View style={s.box}>
            <Text style={[s.mono, { fontSize: 6.8, color: C.ink3 }]}>Base case · realistic</Text>
            <Text style={{ fontFamily: "BricolageCond", fontSize: 30 }}>{fmtInt(f.base.attendees)}</Text>
            <Text style={s.p}>Same channel mix and efficiency as 2025 at a {fmtInr(f.base.budget)} budget.</Text>
          </View>
          <View style={[s.box, { backgroundColor: C.lime, borderColor: C.ink }]}>
            <Text style={[s.mono, { fontSize: 6.8, color: C.ink }]}>Stretch target · ambitious</Text>
            <Text style={{ fontFamily: "BricolageCond", fontSize: 38 }}>{fmtInt(f.stretch.attendees)}</Text>
            <Text style={[s.p, { color: C.ink }]}>+{uplift}% vs 2025 for {fmtInr(f.stretch.budget)}: base plus the funded experiments (overlap-adjusted) and a {((p.uplift?.value ?? 0) * 100).toFixed(0)}-point show-up lift.</Text>
          </View>
          <View style={[s.box, { flexGrow: 1 }]}>
            <Text style={s.h}>Why believe the number</Text>
            {[
              `Every base-case rate is observed in 2025, not guessed.`,
              `Stretch counts ${fmtInt(f.experiments_net.attendees)} of ${fmtInt(f.experiments_net.gross_attendees)} gross estimated attendees, after discounting channel overlap.`,
              `Registrations reach ${fmtPct(f.stretch.audience_penetration)} of the sized audiences, a modest share.`,
              `Each bet has a stop rule (slide 3), so misses are caught early.`,
            ].map((t) => <Text key={t} style={[s.p, { marginBottom: 2 }]}>• {t}</Text>)}
          </View>
        </View>
      </View>
      </View>
      <Footer n={1} d={d} />
    </Page>
  );
}

// ------------------------------------------------------------------ slide 2
const DEC: Record<string, { t: string; bg: string; c: string }> = { double_down: { t: "Double down", bg: C.lime, c: C.ink }, invest: { t: "Invest", bg: C.limeWash, c: C.limeDeep }, test: { t: "Test small", bg: C.canvas, c: C.ink2 }, reduce: { t: "Reduce", bg: C.amberWash, c: "#7a4f0a" }, reject: { t: "Reject", bg: C.coralWash, c: "#b3321a" } };
function Slide2({ d }: { d: BriefData }) {
  const cols = [{ k: "#", w: 18 }, { k: "Strategy & concept", w: 190 }, { k: "Why it could work (2025 evidence)", w: 168 }, { k: "ICE", w: 48 }, { k: "Est. incremental", w: 74 }, { k: "Budget · resources", w: 112 }, { k: "Timeline", w: 62 }, { k: "Test & primary KPI", w: 150 }, { k: "Bet", w: 58 }];
  const top = d.ranked.filter((e) => e.decision === "double_down" || e.decision === "invest");
  const cut = d.ranked.filter((e) => e.decision === "reduce" || e.decision === "reject");
  return (
    <Page size={[W, H]} style={s.page}>
      <View style={{ height: H - 48, overflow: "hidden" }}>
      <Header n={2} d={d} title="Where will you place your bets?" sub="Five distinct ideas ranked by ICE (Impact × Confidence × Ease, each 1–10). Estimates are assumptions, discounted for overlap between channels." />
      <View style={{ flexDirection: "row", borderBottomWidth: 0.8, borderBottomColor: C.ink }}>{cols.map((c) => <Text key={c.k} style={[s.th, { width: c.w }]}>{c.k}</Text>)}</View>
      {d.ranked.slice(0, 5).map((e) => {
        const ch = e.baseline_channel_ids.map((id) => d.channels[id]).filter(Boolean)[0];
        const dec = DEC[e.decision];
        return (
          <View key={e.id} style={{ flexDirection: "row", borderBottomWidth: 0.5, borderBottomColor: C.rule, backgroundColor: e.decision === "reject" ? "#f7f6f1" : undefined }}>
            <Text style={[s.td, { width: 18, fontFamily: "BricolageCond", fontSize: 14 }]}>{e.rank}</Text>
            <View style={{ width: 190, paddingRight: 6, paddingVertical: 3.5 }}><Text style={{ fontSize: 8, fontWeight: 700 }}>{e.title}</Text><Text style={[s.p, { fontSize: 6.8 }]}>{clip(e.description, 140)}</Text></View>
            <View style={{ width: 168, paddingRight: 6, paddingVertical: 3.5 }}>
              <Text style={[s.p, { fontSize: 6.8 }]}>{clip(e.rationale, 118)}</Text>
              {ch && <Text style={[s.mono, { fontSize: 6.2, color: C.ink, marginTop: 2 }]}>{ch.campaign_name}: {fmtInr(ch.cost_per_attendee)}/verified · {fmtPct(ch.registration_to_attendance)} show-up</Text>}
            </View>
            <View style={{ width: 48, paddingVertical: 3.5 }}><Text style={[s.mono, { fontSize: 9, fontWeight: 500 }]}>{e.ice}</Text><Text style={[s.mono, { fontSize: 6, color: C.ink3 }]}>{e.impact}×{e.confidence}×{e.ease}</Text></View>
            <View style={{ width: 74, paddingVertical: 3.5 }}><Text style={[s.mono, { fontSize: 7 }]}>+{fmtInt(e.est_incremental_registrations)} reg</Text><Text style={[s.mono, { fontSize: 7 }]}>+{fmtInt(e.est_incremental_attendees)} att</Text><Text style={[s.mono, { fontSize: 6, color: C.ink3 }]}>net +{fmtInt(e.net_attendees)} ({fmtInt(e.overlap_pct)}% overlap)</Text></View>
            <View style={{ width: 112, paddingRight: 5, paddingVertical: 3.5 }}><Text style={[s.mono, { fontSize: 7.5, fontWeight: 500 }]}>{fmtInr(e.budget_inr)}</Text><Text style={[s.p, { fontSize: 6.5 }]}>{clip(e.resources, 70)}</Text></View>
            <Text style={[s.td, { width: 62, fontSize: 6.6, color: C.ink2 }]}>{clip(e.timeline, 60)}</Text>
            <View style={{ width: 150, paddingRight: 5, paddingVertical: 3.5 }}><Text style={[s.p, { fontSize: 6.6 }]}>{clip(e.test_design, 100)}</Text><Text style={{ fontSize: 6.8, fontWeight: 600, marginTop: 1.5 }}>KPI: {clip(e.primary_kpi, 60)}</Text></View>
            <View style={{ width: 58, paddingVertical: 4 }}><Text style={[s.tag, { backgroundColor: dec.bg, color: dec.c, alignSelf: "flex-start" }]}>{dec.t}</Text></View>
          </View>
        );
      })}
      <View style={{ flexDirection: "row", gap: 10, marginTop: 8 }}>
        <View style={[s.box, { flex: 1.2, backgroundColor: C.limeWash, borderColor: C.limeDeep }]}>
          <Text style={s.h}>Double down</Text>
          {top.map((e) => <Text key={e.id} style={[s.p, { color: C.ink, marginBottom: 2 }]}>• <Text style={{ fontWeight: 700 }}>{e.title}</Text>: +{fmtInt(e.net_attendees)} net attendees for {fmtInr(e.budget_inr)} ({fmtInr(e.cost_per_net_attendee)} each).</Text>)}
          <Text style={[s.p, { marginTop: 2 }]}>These channels convert registrants into verified attendees best in the 2025 data, and they bring people who arrive with peers.</Text>
        </View>
        <View style={[s.box, { flex: 1.2, backgroundColor: "#fff9f6", borderColor: "#f2b3a3" }]}>
          <Text style={s.h}>Reduce or reject</Text>
          {cut.map((e) => <Text key={e.id} style={[s.p, { color: C.ink, marginBottom: 2 }]}>• <Text style={{ fontWeight: 700 }}>{e.title}</Text> ({DEC[e.decision].t.toLowerCase()}): {clip(e.confidence_note, 110)}</Text>)}
        </View>
        <View style={[s.box, { flex: 1 }]}>
          <Text style={s.h}>Portfolio and trade-offs</Text>
          <KV k="Funded ideas" v={String(d.portfolio.funded_count)} />
          <KV k="Gross estimated attendees" v={`+${fmtInt(d.portfolio.gross_attendees)}`} />
          <KV k="Overlap discount" v={`−${fmtInt(d.portfolio.overlap_discount_attendees)}`} />
          <KV k="Net estimated attendees" v={`+${fmtInt(d.portfolio.net_attendees)}`} strong />
          <KV k="Funded budget" v={fmtInr(d.portfolio.budget)} strong />
          <Text style={[s.p, { fontSize: 6.5, marginTop: 3 }]}>Partnerships and ambassadors compete for the same campuses, so ambassadors expand only to non-partner colleges. Referrals depend on registrant volume from the other channels.</Text>
        </View>
      </View>
      </View>
      <Footer n={2} d={d} />
    </Page>
  );
}

// ------------------------------------------------------------------ slide 3
function Slide3({ d }: { d: BriefData }) {
  const cols = [{ k: "Idea", w: 128 }, { k: "Critical variable", w: 130 }, { k: "Leading indicators", w: 120 }, { k: "Scale when", w: 118 }, { k: "Stop or change when", w: 118 }, { k: "Biggest risk", w: 110 }, { k: "Action when performance moves", w: 176 }];
  const b = d.forecast.benchmark;
  return (
    <Page size={[W, H]} style={s.page}>
      <View style={{ height: H - 48, overflow: "hidden" }}>
      <Header n={3} d={d} title="How will you know what's working?" sub="Each bet has a measurable scale and stop rule, leading indicators we can read weekly, and a pre-agreed response." />
      <View style={{ flexDirection: "row", borderBottomWidth: 0.8, borderBottomColor: C.ink }}>{cols.map((c) => <Text key={c.k} style={[s.th, { width: c.w }]}>{c.k}</Text>)}</View>
      {d.ranked.slice(0, 5).map((e) => (
        <View key={e.id} style={{ flexDirection: "row", borderBottomWidth: 0.5, borderBottomColor: C.rule }}>
          <View style={{ width: 128, paddingRight: 5, paddingVertical: 3.5 }}><Text style={{ fontSize: 7.6, fontWeight: 700 }}><Text style={s.mono}>{e.rank} </Text>{e.title}</Text><Text style={[s.mono, { fontSize: 6, color: C.ink3, marginTop: 1 }]}>{DEC[e.decision].t}</Text></View>
          <Text style={[s.td, { width: 130, fontSize: 6.8 }]}>{clip(e.critical_variable, 110)}</Text>
          <Text style={[s.td, { width: 120, fontSize: 6.6, color: C.ink2 }]}>{e.secondary_kpis.slice(0, 3).map((k) => `• ${k}`).join("\n")}</Text>
          <View style={{ width: 118, paddingRight: 5, paddingVertical: 3.5 }}><Text style={{ fontSize: 6.8, backgroundColor: C.limeWash, padding: 2 }}>{clip(e.success_threshold, 105)}</Text></View>
          <View style={{ width: 118, paddingRight: 5, paddingVertical: 3.5 }}><Text style={{ fontSize: 6.8, backgroundColor: C.coralWash, padding: 2 }}>{clip(e.failure_threshold, 105)}</Text></View>
          <Text style={[s.td, { width: 110, fontSize: 6.6, color: C.ink2 }]}>{clip(e.risks, 100)}</Text>
          <Text style={[s.td, { width: 176, fontSize: 6.7 }]}>{clip(e.corrective_action, 190)}</Text>
        </View>
      ))}
      <View style={{ flexDirection: "row", gap: 10, marginTop: 8 }}>
        <View style={[s.box, { flex: 1 }]}>
          <Text style={s.h}>Portfolio guardrails (weekly)</Text>
          <KV k="Registrations vs linear pacing to goal" v="behind 10% → reallocate" />
          <KV k={`Registration → attendance (2025: ${fmtPct(b.show_rate)})`} v="below 65% → reminders" />
          <KV k={`Cost per verified attendee (2025: ${fmtInr(b.cost_per_attendee)})`} v="above ₹150 → cut channel" />
          <KV k="Budget run-rate vs approved budget" v="projected over → cap daily" />
          <Text style={[s.p, { fontSize: 6.5, marginTop: 3 }]}>Attendance happens only at the gate, so registration pacing, confirmation rate and show-up are the leading indicators we act on.</Text>
        </View>
        <View style={[s.box, { flex: 1.15 }]}>
          <Text style={s.h}>How the RALLY dashboard supports the call</Text>
          {["Snapshot replay: see exactly what the team knew on any past day, with no future data leaking in.", "“What needs attention?”: rule-based pacing, efficiency, conversion and budget flags, each with evidence, expected gain, risk and a one-click task.", "Experiment monitor: compares each KPI with its success and failure thresholds on the linked campaign, inside the test window only.", "Campaign table and funnel keep anonymous activity separate from people-level conversion."].map((t) => <Text key={t} style={[s.p, { marginBottom: 2 }]}>• {t}</Text>)}
        </View>
        <View style={[s.box, { flex: 1.15, backgroundColor: C.ink, borderColor: C.ink }]}>
          <Text style={[s.h, { color: C.lime }]}>How the Gemini analyst supports it</Text>
          {["Answers from live database tools (funnel, campaigns, budget, experiments, tasks), never from memory.", "Shows numerators, denominators and the tool calls used, and separates evidence from assumptions.", "Says when the data can't answer (demographics, revenue, unique reach, causal lift).", "Drafts the corrective task or budget change. Nothing is written until a person confirms, then the change is verified in the database."].map((t) => <Text key={t} style={[s.p, { color: "#e8e7e0", marginBottom: 2 }]}>• {t}</Text>)}
        </View>
      </View>
      </View>
      <Footer n={3} d={d} />
    </Page>
  );
}

export function BriefDocument({ d }: { d: BriefData }) {
  registerFonts();
  return (
    <Document title={`${d.forecast.scenario.festival_name} — Growth Strategy`} author={d.forecast.scenario.presenter_name || "RALLY"} subject="RISA Growth APM — Challenge A: Attendee Growth" creator="RALLY">
      <Slide1 d={d} />
      <Slide2 d={d} />
      <Slide3 d={d} />
    </Document>
  );
}
