import { useEffect, useState } from "react";

import { useDatabase } from "@/data/DatabaseProvider";
import type { ServiceDay, Shift, TipEntry, TipEntryListItem } from "@/data/types";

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

export function useDays(): ServiceDay[] | null {
  const { repo, revision } = useDatabase();
  const [days, setDays] = useState<ServiceDay[] | null>(null);
  useEffect(() => {
    let active = true;
    repo.listDays().then((rows) => {
      if (active) setDays(rows);
    });
    return () => {
      active = false;
    };
  }, [repo, revision]);
  return days;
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
