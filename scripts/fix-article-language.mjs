/**
 * 一次性清理：把「语言标错」的文章，连同只出现在这些文章里的词条 / 语法项，移到正确的语言空间。
 * 例：英文邮件当时按德语保存，词库里出现 from、dear。
 *
 * 判断语言用的是本地的 detectArticleLanguage（数虚词，不调用 AI，不花 token）。
 * 只处理「能明确判断、且与当前标记不同」的文章；判断不出来（null）的一律不动。
 *
 * 默认只预览（dry-run），不改数据库；确认清单没问题后再加 --apply。
 *
 * 需要 .env.local：NEXT_PUBLIC_SUPABASE_URL、SUPABASE_SERVICE_ROLE_KEY
 *
 * 预览：npm run db:fix-language
 * 执行：npm run db:fix-language -- --apply
 */
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createClient } from "@supabase/supabase-js";
import { detectArticleLanguage } from "../src/lib/language/detectArticleLanguage.ts";

const APPLY = process.argv.includes("--apply");

function loadEnvLocal() {
  const p = resolve(process.cwd(), ".env.local");
  if (!existsSync(p)) return;
  for (const line of readFileSync(p, "utf8").split(/\r?\n/)) {
    const t = line.trim();
    if (!t || t.startsWith("#")) continue;
    const i = t.indexOf("=");
    if (i < 0) continue;
    const k = t.slice(0, i).trim();
    let v = t.slice(i + 1).trim();
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
      v = v.slice(1, -1);
    }
    if (!process.env[k]) process.env[k] = v;
  }
}

loadEnvLocal();

const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
const service = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
if (!url || !service) {
  console.error("需要 NEXT_PUBLIC_SUPABASE_URL 与 SUPABASE_SERVICE_ROLE_KEY（写在 .env.local）");
  process.exit(1);
}

const sb = createClient(url, service, { auth: { persistSession: false, autoRefreshToken: false } });

/** Supabase 单次最多返回 1000 行，这里分页取全 */
async function fetchAll(table, columns, filter) {
  const rows = [];
  for (let from = 0; ; from += 1000) {
    let q = sb.from(table).select(columns).range(from, from + 999);
    if (filter) q = filter(q);
    const { data, error } = await q;
    if (error) throw new Error(`${table}: ${error.message}`);
    rows.push(...data);
    if (data.length < 1000) break;
  }
  return rows;
}

const articles = await fetchAll("articles", "id,user_id,title,language,original_text");

/** 标错语言的文章：id → 正确语言 */
const wrong = new Map();
for (const a of articles) {
  const { language: detected } = detectArticleLanguage(a.original_text ?? "");
  if (detected && detected !== a.language) wrong.set(a.id, { ...a, to: detected });
}

console.log(`文章共 ${articles.length} 篇，语言标错 ${wrong.size} 篇：`);
for (const a of wrong.values()) {
  console.log(`  [${a.language} → ${a.to}] ${a.title ?? "(无标题)"} — ${(a.original_text ?? "").slice(0, 60).replace(/\s+/g, " ")}`);
}
if (wrong.size === 0) process.exit(0);

const langOfArticle = new Map(articles.map((a) => [a.id, a.language]));

/**
 * kind = vocabulary | grammar。
 * 只移动「所有出现位置都在标错文章里」的条目；如果目标语言里已有同名条目（唯一键冲突），跳过并提示。
 */
async function planItems(kind) {
  const itemsTable = `${kind}_items`;
  const occTable = `${kind}_occurrences`;
  const fkCol = `${kind}_item_id`;
  const occ = await fetchAll(occTable, `${fkCol},article_id`);
  const byItem = new Map();
  for (const o of occ) {
    if (!byItem.has(o[fkCol])) byItem.set(o[fkCol], new Set());
    byItem.get(o[fkCol]).add(o.article_id);
  }
  const itemCols =
    kind === "vocabulary"
      ? "id,user_id,language,display_word,normalized_key,part_of_speech"
      : "id,user_id,language,name_de,grammar_key,normalized_key";
  const items = await fetchAll(itemsTable, itemCols);
  const keyOf = (it, lang) =>
    kind === "vocabulary"
      ? `${it.user_id}|${lang}|${it.normalized_key}|${it.part_of_speech}`
      : `${it.user_id}|${lang}|${it.grammar_key}|${it.normalized_key}`;
  const taken = new Set(items.map((it) => keyOf(it, it.language)));

  const move = [];
  const skipped = [];
  for (const it of items) {
    const arts = byItem.get(it.id);
    if (!arts || arts.size === 0) continue;
    const targets = new Set([...arts].map((id) => wrong.get(id)?.to ?? null));
    if (targets.has(null) || targets.size !== 1) continue; // 还在别的正常文章里出现，不动
    const to = [...targets][0];
    if (to === it.language) continue;
    if (taken.has(keyOf(it, to))) {
      skipped.push(it);
      continue;
    }
    taken.add(keyOf(it, to));
    move.push({ ...it, to });
  }
  return { move, skipped, itemsTable };
}

const plans = [await planItems("vocabulary"), await planItems("grammar")];
for (const p of plans) {
  const name = (it) => it.display_word ?? it.name_de ?? it.normalized_key;
  console.log(`\n${p.itemsTable}：移动 ${p.move.length} 条，因目标语言已有同名而跳过 ${p.skipped.length} 条`);
  for (const it of p.move.slice(0, 40)) console.log(`  [${it.language} → ${it.to}] ${name(it)}`);
  if (p.move.length > 40) console.log(`  …另有 ${p.move.length - 40} 条`);
  for (const it of p.skipped) console.log(`  跳过（目标语言已有）：${name(it)}`);
}

if (!APPLY) {
  console.log("\n以上为预览，数据库未改动。确认无误后运行：npm run db:fix-language -- --apply");
  process.exit(0);
}

for (const a of wrong.values()) {
  const { error } = await sb.from("articles").update({ language: a.to }).eq("id", a.id);
  if (error) throw new Error(`articles ${a.id}: ${error.message}`);
}
for (const p of plans) {
  for (const it of p.move) {
    const { error } = await sb.from(p.itemsTable).update({ language: it.to }).eq("id", it.id);
    if (error) throw new Error(`${p.itemsTable} ${it.id}: ${error.message}`);
  }
}
console.log("\n已完成：文章与词条 / 语法项的语言已更新。");
