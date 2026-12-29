/**
 * Core image types derived from the Grid Elasticsearch mapping.
 * See kupua/exploration/mock/mapping.json for the full schema.
 */

interface ImageDimensions {
  width: number;
  height: number;
}

interface ImageAsset {
  file?: string;
  secureUrl?: string;
  mimeType: string;
  size?: number;
  dimensions: ImageDimensions;
  orientation?: string;
  orientedDimensions?: ImageDimensions;
  orientationMetadata?: {
    exifOrientation?: number;
  };
}

interface ImageMetadata {
  title?: string;
  description?: string;
  byline?: string;
  bylineTitle?: string;
  credit?: string;
  creditUri?: string;
  source?: string;
  copyright?: string;
  keywords?: string[];
  subjects?: string[];
  specialInstructions?: string;
  usageInstructions?: string;
  subLocation?: string;
  city?: string;
  state?: string;
  country?: string;
  peopleInImage?: string[];
  dateTaken?: string;
  suppliersReference?: string;
  imageType?: string;
}

export interface UsageRights {
  category?: string;
  photographer?: string;
  supplier?: string;
  suppliersCollection?: string;
  publication?: string;
  creator?: string;
  licence?: string;
  source?: string;
  contentLink?: string;
  restrictions?: string;
}

/**
 * Syndication rights as stored in ES (Mappings.scala:213).
 * Dot-path SOURCE_INCLUDES fetches only the three fields kupua needs;
 * the rest (rightCode, properties, suppliers) are excluded from _source.
 */
interface SyndicationRights {
  /** Date the rights were published (ISO string). */
  published?: string;
  /** True when the rights were inferred rather than explicitly set. */
  isInferred?: boolean;
  /** Sparse array — only the `acquired` boolean is fetched via dot-path. */
  rights?: { acquired?: boolean }[];
}

export type LeaseAccess = "allow-use" | "deny-use" | "allow-syndication" | "deny-syndication";

export interface Lease {
  id: string;
  access: LeaseAccess;
  leasedBy?: string;
  startDate?: string;
  endDate?: string;
  active?: string;
  notes?: string;
  mediaId?: string;
  createdAt?: string;
}

interface Collection {
  path?: string[];
  pathId?: string;
  description?: string;
  actionData?: {
    author?: string;
    date?: string;
  };
}

interface UsageReference {
  type: string;
  uri?: string;
  name?: string;
}

interface Usage {
  id: string;
  platform: string;
  status: string;
  media?: string;
  title?: string;
  dateAdded?: string;
  dateRemoved?: string;
  lastModified?: string;
  references?: UsageReference[];
  digitalUsageMetadata?: {
    webUrl?: string;
    webTitle?: string;
    sectionId?: string;
    composerUrl?: string;
  };
  printUsageMetadata?: {
    sectionName?: string;
    publicationName?: string;
    publicationCode?: string;
    pageNumber?: number;
    edition?: number;
    issueDate?: string;
    orderedBy?: string;
    storyName?: string;
    sectionCode?: string;
    size?: { x: number; y: number };
    layoutId?: number;
    notes?: string;
    source?: string;
  };
  syndicationUsageMetadata?: {
    partnerName: string;
    syndicatedBy?: string;
  };
  frontUsageMetadata?: {
    addedBy: string;
    front: string;
  };
  downloadUsageMetadata?: {
    downloadedBy: string;
  };
  childUsageMetadata?: {
    addedBy: string;
    childMediaId: string;
  };
}

interface Export {
  id?: string;
  type?: string;
  author?: string;
  date?: string;
  master?: ImageAsset;
  assets?: ImageAsset[];
  specification?: Record<string, unknown>;
}

interface UploadInfo {
  filename?: string;
}

interface SoftDeletedMetadata {
  deleteTime?: string;
  deletedBy?: string;
}

/**
 * The main Image document as stored in Elasticsearch.
 */
export interface Image {
  id: string;
  uploadTime: string;
  uploadedBy: string;
  lastModified?: string;

  // Assets
  source: ImageAsset;
  thumbnail?: ImageAsset;
  optimisedPng?: ImageAsset;

  // Metadata
  metadata: ImageMetadata;
  originalMetadata?: ImageMetadata;
  userMetadata?: {
    archived?: boolean;
    labels?: string[];
    lastModified?: string;
    metadata?: ImageMetadata;
    usageRights?: UsageRights;
    photoshoot?: {
      title?: string;
    };
  };

  // Rights
  usageRights?: UsageRights;
  originalUsageRights?: UsageRights;
  syndicationRights?: SyndicationRights;

  // File metadata (EXIF, IPTC, XMP, etc.)
  fileMetadata?: Record<string, unknown>;
  /** Config-driven alias values populated by media-api (`aliases.*` in response). Absent in direct-ES mode. */
  aliases?: Record<string, unknown>;

  // Relationships
  exports?: Export[];
  usages?: Usage[];
  leases?: {
    lastModified?: string;
    leases?: Lease[];
  };
  collections?: Collection[];
  identifiers?: Record<string, unknown>;

  // Upload
  uploadInfo?: UploadInfo;

  // Soft delete
  softDeletedMetadata?: SoftDeletedMetadata;

  /**
   * AI similarity score from KNN search. Kupua-internal — not from ES _source.
   * Present only when the image was returned by a KNN (aiQuery:) search.
   * Value is (1 + cosine_similarity) / 2, normalised to [0, 1].
   */
  __aiScore?: number;
  __availability?: "unavailable" | "deleted";
  /**
   * Media-api's returned imgops link templates (`optimised`, `optimisedPng`). Kupua-internal —
   * kept from API entity links, absent for direct-ES images. Contain signed source URLs that
   * expire after some minutes. Publication keeps a held link while only its signature differs
   * and it has not failed; a failed full picture in Detail or fullscreen preview reads a new one.
   * Used only in canonical media delivery.
   */
  __mediaLinks?: { optimised?: string; optimisedPng?: string };
  __dragResource?: { data: import("@/dal/grid-api/types").ImageData; uri: string; ui: string; crops?: string };
}

