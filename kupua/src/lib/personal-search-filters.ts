import { mapFieldValues, parseFieldChips, serializeFieldChips, type FieldChip } from "@/dal/adapters/elasticsearch/cql-query-edit";

export const PERSONAL_FILTERS = {
  uploads: { key: "uploader", label: "My uploads" },
  crops: { key: "croppedBy", label: "Cropped by me" },
  leases: { key: "leasedBy", label: "Leased by me" },
  deleted: { key: "softDeletedMetadata.deletedBy", label: "Deleted by me" },
  collected: { key: "collections.actionData.author", label: "Added to a collection by me" },
} as const;

export type PersonalFilter = keyof typeof PERSONAL_FILTERS;

const hasKey = (chip: FieldChip, key: string) => chip.key.toLowerCase() === key.toLowerCase();
const isDeleted = (chip: FieldChip) => hasKey(chip, "is") && chip.value.toLowerCase() === "deleted";

export function activePersonalFilters(fields: string, email: string): Set<PersonalFilter> {
  const chips = parseFieldChips(fields);
  return new Set((Object.keys(PERSONAL_FILTERS) as PersonalFilter[]).filter(filter =>
    chips.some(chip => hasKey(chip, PERSONAL_FILTERS[filter].key) && chip.value === email && !chip.negated)
    && (filter !== "deleted" || chips.some(chip => isDeleted(chip) && !chip.negated)),
  ));
}

export function togglePersonalFilter(fields: string, filter: PersonalFilter, email: string, checked?: boolean): string {
  const key = PERSONAL_FILTERS[filter].key;
  const wasActive = activePersonalFilters(fields, email).has(filter);
  if (checked === wasActive) return fields;
  const chips = parseFieldChips(fields).filter(chip => !(hasKey(chip, key) && chip.value === email));
  if (filter === "deleted") {
    if (wasActive && !chips.some(chip => hasKey(chip, key))) return serializeFieldChips(chips.filter(chip => !isDeleted(chip)));
    if (!wasActive && !chips.some(chip => isDeleted(chip) && !chip.negated)) {
      return serializeFieldChips([...chips.filter(chip => !isDeleted(chip)),
        { key: "is", value: "deleted", negated: false }, { key, value: email, negated: false }]);
    }
  }
  if (!wasActive) chips.push({ key, value: email, negated: false });
  return serializeFieldChips(chips);
}

const isPersonalKey = (key: string) => Object.values(PERSONAL_FILTERS).some(filter => filter.key.toLowerCase() === key.toLowerCase());

export function personalChipValue(key: string, value: string, email: string | null | undefined): string {
  return email === value && isPersonalKey(key) ? "me" : value;
}

export function expandPersonalValues(query: string, email: string | null | undefined): string {
  return email && /\bme\b/i.test(query)
    ? mapFieldValues(query, (key, value) => isPersonalKey(key) && value.toLowerCase() === "me" ? email : value)
    : query;
}