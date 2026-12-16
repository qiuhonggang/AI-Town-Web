/** Higher values signal a more pressing unmet need, on the same scale as hunger. */
export interface SocialNeeds {
  safety: number;
  social: number;
  belonging: number;
  purpose: number;
}

export type LifeEvent = 'gift' | 'blessing' | 'disaster' | 'weather' | 'life' | 'mind';

export interface ResidentLife {
  age: number;
  lifespan: number;
  sex: 'male' | 'female';
  householdId: string;
  communityId?: string;
  partnerId?: string;
  parentIds: string[];
  childrenIds: string[];
  traits: string[];
  values: string;
  needs: SocialNeeds;
  emotion: string;
  /** A person's own trust in other individuals, from -100 to 100. */
  relationships: Record<string, number>;
  belief: {
    faith: number;
    interpretation: string;
    creed: string;
    role?: '先知' | '追随者' | '异见者';
    vision?: boolean;
  };
  /** Newest first. Older events are condensed into longMemory. */
  memories: string[];
  longMemory: string;
  lastWeather?: string;
  lastDisaster?: string;
  lastExperienceAt?: number;
  lastSpeechAt?: number;
  emotionUntil?: number;
}
