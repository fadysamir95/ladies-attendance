"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { collection, doc, getDoc, getDocs, query, where } from "firebase/firestore";
import { db } from "@/lib/firebase";
import ChurchLoader from "@/app/components/ChurchLoader";

type Woman = { id: string; code: number; name: string };
type AttendanceDoc = { records?: Record<string, unknown> };

const PRIMARY = "#152755";
const TOP_N = 50;

function toISODate(d: Date) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

// All Mondays of a year, up to today for the current year
function getMondaysOfYear(year: number): string[] {
  const res: string[] = [];
  const d = new Date(year, 0, 1);
  d.setDate(1 + ((1 - d.getDay() + 7) % 7));
  const end = new Date(year, 11, 31);
  const today = new Date();
  const limit = year === today.getFullYear() ? today : end;
  for (; d <= limit; d.setDate(d.getDate() + 7)) res.push(toISODate(new Date(d)));
  return res;
}

export default function YearlyReportPage() {
  const [year, setYear] = useState(new Date().getFullYear());
  const [women, setWomen] = useState<Woman[]>([]);
  const [att, setAtt] = useState<Record<string, AttendanceDoc>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const weekKeys = useMemo(() => getMondaysOfYear(year), [year]);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      setError(null);
      try {
        const snap = await getDocs(query(collection(db, "women"), where("active", "==", true)));
        const list = snap.docs.map((d) => ({ id: d.id, ...d.data() } as Woman));
        const pairs = await Promise.all(
          weekKeys.map(async (wk) => {
            const s = await getDoc(doc(db, "attendance", wk));
            return [wk, s.exists() ? (s.data() as AttendanceDoc) : {}] as const;
          })
        );
        if (cancelled) return;
        setWomen(list);
        setAtt(Object.fromEntries(pairs));
      } catch {
        if (!cancelled) setError("حدث خطأ أثناء تحميل البيانات. تأكد من الاتصال بالإنترنت ثم حاول مرة أخرى.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    load();
    return () => {
      cancelled = true;
    };
  }, [weekKeys]);

  // Only count meetings that actually have attendance recorded
  const heldWeeks = useMemo(
    () => weekKeys.filter((wk) => Object.keys(att[wk]?.records ?? {}).length > 0),
    [weekKeys, att]
  );

  const top = useMemo(() => {
    const rows = women.map((w) => {
      const present = heldWeeks.filter((wk) => !!att[wk]?.records?.[w.id]).length;
      const pct = heldWeeks.length ? Math.round((present / heldWeeks.length) * 100) : 0;
      return { w, present, pct };
    });
    rows.sort((a, b) => b.present - a.present || (a.w.code ?? 0) - (b.w.code ?? 0));
    return rows.slice(0, TOP_N);
  }, [women, heldWeeks, att]);

  function exportExcel() {
    const esc = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
    const header = ["الترتيب", "الرقم", "الاسم", "مرات الحضور", "عدد الاجتماعات", "نسبة الحضور"];
    const lines = [
      header.map(esc).join(","),
      ...top.map(({ w, present, pct }, i) =>
        [i + 1, w.code, w.name, present, heldWeeks.length, `${pct}%`].map(esc).join(",")
      ),
    ];
    const blob = new Blob(["﻿" + lines.join("\r\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `top-${TOP_N}-attendance-${year}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  if (loading) return <ChurchLoader text="جاري تحميل تقرير السنة ..." />;

  const th: React.CSSProperties = { border: "1px solid #ddd", padding: 8, background: "#f7f7f7", textAlign: "center" };
  const td: React.CSSProperties = { border: "1px solid #ddd", padding: 8, textAlign: "center" };
  const btn: React.CSSProperties = {
    padding: "10px 14px",
    borderRadius: 999,
    fontWeight: 900,
    cursor: "pointer",
    border: "1px solid #e5e7eb",
    background: "white",
    fontFamily: "cairo",
  };

  return (
    <div dir="rtl" style={{ padding: 16, background: "#f6f7fb", minHeight: "calc(100vh - 70px)", maxWidth: 900, margin: "auto" }}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap", alignItems: "center" }}>
        <div>
          <h2 style={{ margin: 0 }}>أكثر {TOP_N} سيدة مواظبة خلال {year}</h2>
          <div style={{ marginTop: 6, opacity: 0.7, fontSize: 13 }}>
            عدد الاجتماعات المسجّلة: <b>{heldWeeks.length}</b> | عدد السيدات: <b>{women.length}</b>
          </div>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button type="button" style={btn} onClick={() => setYear((y) => y - 1)}>
            ➡ السنة السابقة
          </button>
          <button
            type="button"
            style={{ ...btn, background: PRIMARY, color: "white", border: `1px solid ${PRIMARY}` }}
            onClick={() => setYear(new Date().getFullYear())}
            disabled={year === new Date().getFullYear()}
          >
            السنة الحالية
          </button>
          <button type="button" style={btn} onClick={() => setYear((y) => y + 1)} disabled={year >= new Date().getFullYear()}>
            السنة التالية ⬅
          </button>
          <button
            type="button"
            style={{ ...btn, background: "#065f46", color: "white", border: "1px solid #065f46" }}
            onClick={exportExcel}
            disabled={top.length === 0}
          >
            تصدير Excel
          </button>
          <Link href="/reports"style={{ ...btn, textDecoration: "none", color: "#111827" }}>
            التقرير الشهري
          </Link>
        </div>
      </div>

      {error && <div style={{ marginTop: 12, color: "#991b1b", fontWeight: 900 }}>{error}</div>}

      <div style={{ marginTop: 12, background: "white", border: "1px solid #e7e7e7", borderRadius: 18, padding: 14, overflowX: "auto" }}>
        <table style={{ borderCollapse: "collapse", width: "100%" }}>
          <thead>
            <tr>
              <th style={th}>الترتيب</th>
              <th style={th}>الرقم</th>
              <th style={th}>الاسم</th>
              <th style={th}>مرات الحضور</th>
              <th style={th}>نسبة الحضور</th>
            </tr>
          </thead>
          <tbody>
            {top.map(({ w, present, pct }, i) => (
              <tr key={w.id}>
                <td style={td}>{i + 1}</td>
                <td style={td}>{w.code}</td>
                <td style={{ ...td, textAlign: "right" }}>{w.name}</td>
                <td style={td}>
                  {present} / {heldWeeks.length}
                </td>
                <td style={td}>{pct}%</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
