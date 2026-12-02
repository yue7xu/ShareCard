export type Header = {
  title: string;
  site: string;
  image: string | null;
};

export type Fact = { key: string; label: string; value: string; source?: string };

export type Source =
  | { kind: 'place'; id: string; url: string; placeType: string; header: Header; facts: Fact[] }
  | { kind: 'link'; id: string; url: string; header: Header | null };

export type Detail = { key: string; label: string; value: string; because: string[]; about?: string };

export type DraftCard = {
  id: string;
  url: string;
  header: Header;
  details: Detail[];
  suggestions: Detail[];
};

export type Notice = { headline: string; detail: string };

export type CardResponse = {
  cards: DraftCard[];
  /** Several places only: what the hours say about the time the sender named. */
  notice?: Notice;
  links: { id: string; url: string; header: Header | null }[];
  ms: number;
  error?: string;
};
