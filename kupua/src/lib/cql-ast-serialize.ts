/**
 * Serializes the live AST supplied to suggestions. CQL's queryChange text
 * preserves quotes since 1.8.8, but getSuggestions receives only an AST
 * and CQL does not export its AST serializer.
 */
import type {
  CqlBinary,
  CqlExpr,
  CqlField,
  CqlGroup,
  CqlQuery,
  CqlStr,
} from "@guardian/cql";

const NEEDS_QUOTING = /[\s:()"]/;

export function queryStrFromAst(query: CqlQuery): string {
  if (!query.content) return "";
  return strFromBinary(query.content);
}

function strFromBinary(binary: CqlBinary): string {
  const left = strFromExpr(binary.left);
  const right = binary.right
    ? `${binary.right.operator === "AND" ? "AND" : ""} ${strFromBinary(binary.right.binary)}`
    : "";
  return (left ?? "") + (right ? ` ${right.trim()}` : "");
}

function strFromExpr(expr: CqlExpr): string | undefined {
  const { content, polarity } = expr;
  const polarityChar = polarity === "NEGATIVE" ? "-" : "";
  const rendered = (() => {
    switch (content.type) {
      case "CqlStr":
        return strFromStr(content);
      case "CqlGroup":
        return strFromGroup(content);
      case "CqlBinary":
        return strFromBinary(content);
      case "CqlField":
        return strFromField(content);
    }
  })();
  return `${polarityChar}${rendered}`;
}

function strFromStr(str: CqlStr): string {
  return NEEDS_QUOTING.test(str.searchExpr)
    ? `"${str.searchExpr}"`
    : str.searchExpr;
}

function strFromGroup(group: CqlGroup): string {
  return `(${strFromBinary(group.content).trim()})`;
}

function strFromField(field: CqlField): string {
  const keyLiteral = field.key.literal ?? "";
  const key = NEEDS_QUOTING.test(keyLiteral) ? `"${keyLiteral}"` : keyLiteral;
  const valueLiteral = field.value?.literal ?? "";
  const value = NEEDS_QUOTING.test(valueLiteral)
    ? `"${valueLiteral}"`
    : valueLiteral;
  return `${key ?? ""}:${value}`;
}
