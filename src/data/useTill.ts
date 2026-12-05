import { useEffect, useState } from "react";

import { useDatabase } from "@/data/DatabaseProvider";
import type { DayPool, Preferences, Shift, TipEntry, TipEntryListItem, TipOutRule } from "@/data/types";

export function useShifts(): Shift[] | null {
  const { repo, revision } = useDatabase();
  const [shifts, setShifts] = useState<Shift[] | null>(null);
  useEffect(() => {
    let active = true;
    repo.listShifts().then((rows) => {
      if (active) setShifts(rows);
    });
    return () => {
      active = false;
    };
  }, [repo, revision]);
  return shifts;
}

export function useEntries(): TipEntryListItem[] | null {
  const { repo, revision } = useDatabase();
  const [entries, setEntries] = useState<TipEntryListItem[] | null>(null);
  useEffect(() => {
    let active = true;
    repo.listEntries().then((rows) => {
      if (active) setEntries(rows);
    });
    return () => {
      active = false;
    };
  }, [repo, revision]);
  return entries;
}

export function useShift(id: string | undefined): Shift | null | undefined {
  const { repo, revision } = useDatabase();
  const [shift, setShift] = useState<Shift | null | undefined>(undefined);
  useEffect(() => {
    if (!id) return;
    let active = true;
    repo.getShift(id).then((row) => {
      if (active) setShift(row);
    });
    return () => {
      active = false;
    };
  }, [repo, revision, id]);
  if (!id) return null;
  return shift;
}

export function useTipOutRules(): TipOutRule[] | null {
  const { repo, revision } = useDatabase();
  const [rules, setRules] = useState<TipOutRule[] | null>(null);
  useEffect(() => {
    let active = true;
    repo.listTipOutRules().then((rows) => {
      if (active) setRules(rows);
    });
    return () => {
      active = false;
    };
  }, [repo, revision]);
  return rules;
}

export function useDayPools(): DayPool[] | null {
  const { repo, revision } = useDatabase();
  const [pools, setPools] = useState<DayPool[] | null>(null);
  useEffect(() => {
    let active = true;
    repo.listDayPools().then((rows) => {
      if (active) setPools(rows);
    });
    return () => {
      active = false;
    };
  }, [repo, revision]);
  return pools;
}

export function usePreferences(): Preferences | null {
  const { repo, revision } = useDatabase();
  const [preferences, setPreferences] = useState<Preferences | null>(null);
  useEffect(() => {
    let active = true;
    repo.getPreferences().then((row) => {
      if (active) setPreferences(row);
    });
    return () => {
      active = false;
    };
  }, [repo, revision]);
  return preferences;
}

export function useEntry(id: string | undefined): TipEntry | null | undefined {
  const { repo, revision } = useDatabase();
  const [entry, setEntry] = useState<TipEntry | null | undefined>(undefined);
  useEffect(() => {
    if (!id) return;
    let active = true;
    repo.getEntry(id).then((row) => {
      if (active) setEntry(row);
    });
    return () => {
      active = false;
    };
  }, [repo, revision, id]);
  if (!id) return null;
  return entry;
}
