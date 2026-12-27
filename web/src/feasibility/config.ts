/** Large synthetic Parquet file read with range requests. Built by pipeline/scripts/make_range_test_file.py. */
export const RANGE_TEST_URL =
  import.meta.env.VITE_RANGE_TEST_URL ?? 'http://localhost:4174/range-test.parquet';

/** Smallest useful Comext query: EU27 imports of HS 7604 from Türkiye, three months. */
export const COMEXT_TEST_URL =
  'https://ec.europa.eu/eurostat/api/comext/dissemination/sdmx/2.1/data/DS-045409/' +
  'M.EU27_2020.TR.7604.1.VALUE_IN_EUROS?startPeriod=2025-01&endPeriod=2025-03&format=SDMX-CSV';
