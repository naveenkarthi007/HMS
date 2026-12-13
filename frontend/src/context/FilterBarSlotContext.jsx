import { createContext, useContext, useState } from 'react';

const FilterBarSlotContext = createContext({ slot: null, setSlot: () => {} });

export function FilterBarSlotProvider({ children }) {
  const [slot, setSlot] = useState(null);
  return <FilterBarSlotContext.Provider value={{ slot, setSlot }}>{children}</FilterBarSlotContext.Provider>;
}

export function useFilterBarSlot() {
  return useContext(FilterBarSlotContext);
}
