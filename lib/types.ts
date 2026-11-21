export type Header = {
  title: string;
  site: string;
  image: string | null;
};

export type Fact = { key: string; label: string; value: string; source?: string };

export type Source =
  | { kind: 'place'; id: string; url: string; placeType: string; header: Header; facts: Fact[] }
  | { kind: 'link'; id: string; url: string; header: Header | null };

export type Detail = { key: string; label: string; value: string; because: string[] };

export type DraftCard = {
  id: string;
  url: string;
  header: Header;
  details: Detail[];
  suggestions: Detail[];
};

export type CardResponse = {
  cards: DraftCard[];
  links: { id: string; url: string; header: Header | null }[];
  ms: number;
  error?: string;
};
