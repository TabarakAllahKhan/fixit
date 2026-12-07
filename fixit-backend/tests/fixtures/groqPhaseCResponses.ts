// Excerpts of the Groq browser-search responses captured in the 2026-12-07
// Phase C live check (Samsung RF28T5001SR). Titles, URLs and page lines are
// copied as received; other results and lines are left out.

const search = (...results: [title: string, url: string][]) => ({
  name: 'browser.search',
  type: 'browser_search',
  search_results: { results: results.map(([title, url]) => ({ title, url, content: '', score: 0 })) },
});

const response = (...tools: unknown[]) => ({ choices: [{ message: { executed_tools: tools } }] });

export const L1_CATALOGUE_URL = 'https://www.repairclinic.com/ProductDetail/2280811';

// L1, "evaporator fan motor": the one allowlisted result is a model catalogue.
export const phaseCFanMotorResponse = response(
  search(
    [
      'DA31-00334C - Samsung Refrigerator Evaporator Fan Motor | Parts Dr',
      'https://partsdr.com/part/da31-00334c-evaporator-fan-motor',
    ],
    [
      'Samsung Refrigerator RF28T5001SR/AA-00 Parts | RF28T5001SR/AA-00 Part List, Diagram, Manual - Repair Clinic',
      L1_CATALOGUE_URL,
    ],
  ),
);

export const L2_SEARS_URL = 'https://www.searspartsdirect.com/product/4li14fv8wi-0046-401/id-da97-13015j';
export const L2_MODEL_PAGE_URL =
  'https://www.appliancepartspros.com/right-refrigerator-door-parts-for-samsung-rf28t5001sr-aa-00.html';
export const L2_MODEL_PAGE_TITLE =
  'Parts for Samsung RF28T5001SR/AA-00: Right Refrigerator Door Parts - AppliancePartsPros.com';

export const L2_OPENED_PAGE_TEXT = `L3: Parts for Samsung RF28T5001SR/AA-00: Right Refrigerator Door Parts -
L4: AppliancePartsPros.com
L5:
L8: # Parts for Samsung RF28T5001SR/AA-00: Right Refrigerator Door Parts
L9:
L16: ### Refrigerator Door Assembly Right Side
L17:
L20: Complete right-side refrigerator door assembly including outer and inner
L21: structure with integrated components. Replace when cracked, damaged, or warped.
L22:
L25: **$466.85**
L26:
L27: IN STOCK
L28:
L52: ### Refrigerator Door Gasket Assembly
L53:
L54: By: Samsung Part Number: **DA97-13015J**
L55:
L56: Door gasket assembly creates an airtight seal to maintain temperature and prevent
L57: energy loss. Replace if torn, cracked, or not sealing properly.
L58:
L59: **$109.68**
L60:
L61: IN STOCK`;

// L2, "door gasket": the model page arrives twice, first without text.
export const phaseCDoorGasketResponse = response(
  search(
    ['Refrigerator Door Gasket DA97-13015J parts | Sears PartsDirect', L2_SEARS_URL],
    [L2_MODEL_PAGE_TITLE, L2_MODEL_PAGE_URL],
  ),
  {
    name: 'browser.open',
    type: 'browser.open',
    search_results: {
      results: [
        {
          title: 'www.appliancepartspros.com - viewing lines [0 - 160] of 160',
          url: L2_MODEL_PAGE_URL,
          content: L2_OPENED_PAGE_TEXT,
        },
      ],
    },
  },
);
