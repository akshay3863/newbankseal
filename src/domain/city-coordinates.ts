/**
 * Approximate centres of the cities we list, by slug, as [latitude, longitude].
 *
 * Used only to turn a visitor's device position into "the nearest city we cover"
 * without sending that position to a geocoding service. A city's listings carry map
 * pins only when an admin enters them, so their average cannot be relied on; these
 * centres can. A city missing here falls back to the average of its pinned listings,
 * and can still be matched by name from the network's guess.
 *
 * A district rather than a city (Krishna, North 24 Parganas) is placed at its
 * headquarters' side of the district, which is where most of its inventory is.
 */
export const CITY_CENTRES: Readonly<Record<string, readonly [lat: number, lng: number]>> = {
  agra: [27.177, 78.008],
  ahmedabad: [23.023, 72.571],
  alwar: [27.553, 76.635],
  amravati: [20.937, 77.779],
  amritsar: [31.634, 74.873],
  belagavi: [15.85, 74.498],
  bengaluru: [12.972, 77.595],
  bhopal: [23.26, 77.413],
  bulandshahr: [28.407, 77.849],
  chennai: [13.083, 80.271],
  delhi: [28.614, 77.209],
  hyderabad: [17.385, 78.487],
  jaipur: [26.912, 75.787],
  jalgaon: [21.004, 75.563],
  jodhpur: [26.238, 73.024],
  junagadh: [21.522, 70.457],
  kanpur: [26.449, 80.331],
  kollam: [8.893, 76.614],
  kolkata: [22.573, 88.364],
  'krishna-district': [16.3, 80.9],
  lucknow: [26.847, 80.947],
  mumbai: [19.076, 72.878],
  nashik: [19.998, 73.79],
  'north-24-parganas': [22.72, 88.48],
  palakkad: [10.787, 76.654],
  pune: [18.52, 73.857],
  raipur: [21.251, 81.63],
  surat: [21.17, 72.831],
};
