// The places on the "About the founder" map: each city, the buildings there, what the card says about each one,
// and the simple shapes its 3D model is made of. Read by founder-map.js.
//
// The models are simplified and NOT to scale: enough to recognise the kind of building, no more. In cities with
// several sites that are far apart in real life (Grand Rapids, Lansing), the sites are set side by side on one base.
// Every fact on a card comes from a public source; the sources are listed in the README ("About the founder map").
//
// To add a building: copy one building block, give it a new id, and describe it with boxes.
//   Directions: x runs east, z runs south, heights go up. One unit is roughly a metre. A floor is about 3.6 units.
//   box:     { shape: "box", x, z, w, d, h, y0, rot, floors }   w = size east-west, d = size north-south, before turning by rot degrees
//   pyramid: { shape: "pyramid", x, z, w, d, h, floors }
//   prism:   { shape: "prism", poly: [[x, z], ...], h, floors }   any outline, pushed up
//   cyl:     { shape: "cyl", x, z, r, h, floors }
//   A city may also give "yaw" (the side the camera looks from: 0 = from the south, -90 = from the west) and
//   "yawTall", the side to look from on an upright phone, where a narrower view makes the model bigger.
//   floors = rows of lit windows (0 = blank walls). y0 = height of the part's base above the ground.
// "blocks" are the surroundings (dark, not selectable). "ground" is flat colour: road, water, grass, lot, field, path.
(() => {
  "use strict";
  const F = 3.6; // height of one floor

  window.FounderMapPlaces = { cities: [
    // ------------------------------------------------------------------ Grand Rapids
    {
      id: "grand-rapids", name: "Grand Rapids", lon: -85.6681, lat: 42.9634, label: "left", yaw: -30, yawTall: -75, pitch: 40,
      slab: { w: 350, d: 240, h: 8 },
      ground: [
        { kind: "water", line: [[-125, -120], [-130, -40], [-122, 40], [-129, 120]], width: 26 },   // the Grand River
        { kind: "road", line: [[-168, -120], [-168, 120]], width: 6 },            // Front Avenue, on the west bank
        { kind: "road", line: [[-175, 14], [12, 14]], width: 9 },                 // Fulton Street, crossing the river
        { kind: "road", line: [[-168, -34], [-52, -34]], width: 6 },              // the Sixth Street Bridge
        { kind: "road", line: [[-52, -62], [-52, 104]], width: 9 },               // Ottawa Avenue
        { kind: "grass", poly: [[34, -112], [167, -112], [167, -30], [34, -30]] },// Kids' Food Basket site
        { kind: "field", poly: [[98, -106], [161, -106], [161, -44], [98, -44]] },
        { kind: "path", line: [[108, -102], [108, -48]], width: 2 }, { kind: "path", line: [[119, -102], [119, -48]], width: 2 },
        { kind: "path", line: [[130, -102], [130, -48]], width: 2 }, { kind: "path", line: [[141, -102], [141, -48]], width: 2 },
        { kind: "path", line: [[152, -102], [152, -48]], width: 2 },
        { kind: "road", line: [[40, -30], [40, -116]], width: 7 },
        { kind: "lot", poly: [[34, 22], [167, 22], [167, 112], [34, 112]] },      // Switch campus
        { kind: "road", line: [[28, 106], [170, 106]], width: 7 },
      ],
      blocks: [
        { shape: "box", x: -72, z: -54, w: 30, d: 30, h: 9 },                     // the concert hall beside Venue Tower
        { shape: "cyl", x: -16, z: 52, r: 27, h: 15, sides: 28 },                 // Van Andel Arena
        { shape: "box", x: -2, z: -62, w: 30, d: 34, h: 22 },
        { shape: "box", x: -90, z: 84, w: 34, d: 24, h: 16 },
        { shape: "box", x: -152, z: 62, w: 20, d: 36, h: 12 },                    // the west bank
        { shape: "box", x: -153, z: -12, w: 16, d: 18, h: 7 },
      ],
      buildings: [
        { id: "venue-tower", name: "Venue Tower", kind: "11-story apartment tower",
          facts: ["94 apartments, finished in 2017.", "Shares its site with a concert hall in downtown's Arena District."],
          parts: [{ shape: "box", x: -70, z: -14, w: 22, d: 30, h: 11 * F, floors: 11 }] },
        { id: "arena-place", name: "Arena Place", kind: "11-story apartments, offices and parking",
          facts: ["About 100 apartments, offices, shops and a parking ramp in one building, finished in 2016.", "The law firm Miller Johnson took the top four floors."],
          // shops at street level, four blank floors of parking, then six floors of apartments and offices
          parts: [{ shape: "box", x: -74, z: 44, w: 34, d: 46, h: F, floors: 1 }, { shape: "box", x: -74, z: 44, w: 34, d: 46, h: 4 * F, y0: F },
                  { shape: "box", x: -74, z: 42, w: 31, d: 40, h: 6 * F, y0: 5 * F, floors: 6 }] },
        // River's Edge and Grand View Place face each other across the river, just north of the Sixth Street Bridge.
        { id: "rivers-edge", name: "River's Edge", kind: "5-story apartments on the Grand River",
          facts: ["32 apartments on the river's east bank, with a restaurant on the ground floor.", "Construction began in March 2017 and was finished in 2018."],
          parts: [{ shape: "box", x: -96, z: -92, w: 16, d: 32, h: 5 * F, floors: 5 }] },
        { id: "grand-view-place", name: "Grand View Place", kind: "4-story affordable apartments on the Grand River",
          facts: ["68 apartments on the river's west bank.", "Built to the LEED Silver green-building standard, with a rooftop deck that looks over the river."],
          parts: [{ shape: "box", x: -153.5, z: -78, w: 13, d: 64, h: 4 * F, floors: 4 }] },
        { id: "kids-food-basket", name: "Kids' Food Basket", kind: "Headquarters and farm of a children's food charity",
          facts: ["About 30,000 square feet, opened in 2019.", "Sits on about 10 acres of farmland, with a greenhouse and a learning barn."],
          parts: [{ shape: "box", x: 68, z: -60, w: 46, d: 20, h: 2 * F, floors: 2 }, { shape: "box", x: 72, z: -92, w: 20, d: 9, h: 4.5, floors: 1 },
                  { shape: "box", x: 50, z: -92, w: 10, d: 9, h: 5 }, { shape: "pyramid", x: 50, z: -92, w: 11, d: 10, h: 3.5, y0: 5 }] },
        { id: "switch", name: "Switch data center campus", kind: "Data center campus", place: "Gaines Township, just south of Grand Rapids",
          facts: ["A seven-story pyramid built by Steelcase in 1989, reopened as a data center in 2017.", "Work on a second data center building of about 312,000 square feet, next to the pyramid, began in 2022."],
          parts: [{ shape: "pyramid", x: 130, z: 66, w: 56, d: 56, h: 34, floors: 7 }, { shape: "box", x: 68, z: 56, w: 46, d: 60, h: 11 }] },
      ],
    },
    // ------------------------------------------------------------------ Ionia
    {
      id: "ionia", name: "Ionia", lon: -85.0711, lat: 42.9873, label: "above", yaw: -28, pitch: 42,
      slab: { w: 230, d: 190, h: 8 },
      ground: [
        { kind: "road", line: [[-115, 84], [115, 84]], width: 8 },
        { kind: "road", line: [[0, 84], [0, 62]], width: 6 },
        { kind: "grass", poly: [[-86, -64], [86, -64], [86, 48], [-86, 48]] },
        { kind: "path", line: [[-92, -70], [92, -70], [92, 54], [-92, 54], [-92, -70]], width: 2.5 },
      ],
      blocks: [],
      buildings: [
        { id: "handlon", name: "Richard A. Handlon Correctional Facility", kind: "State prison",
          facts: ["Opened in 1958 and run by the Michigan Department of Corrections.", "This model is generic on purpose. It does not show the real layout."],
          parts: [
            { shape: "box", x: 0, z: 52, w: 46, d: 14, h: 2 * F, floors: 2 },
            { shape: "box", x: -56, z: 6, w: 34, d: 12, h: 2 * F, floors: 2 }, { shape: "box", x: 0, z: 6, w: 34, d: 12, h: 2 * F, floors: 2 }, { shape: "box", x: 56, z: 6, w: 34, d: 12, h: 2 * F, floors: 2 },
            { shape: "box", x: -56, z: -36, w: 34, d: 12, h: 2 * F, floors: 2 }, { shape: "box", x: 0, z: -36, w: 34, d: 12, h: 2 * F, floors: 2 }, { shape: "box", x: 56, z: -36, w: 34, d: 12, h: 2 * F, floors: 2 },
          ] },
      ],
    },
    // ------------------------------------------------------------------ Lansing
    {
      id: "lansing", name: "Lansing", lon: -84.5555, lat: 42.7325, label: "below-left", yaw: -30, yawTall: -75, pitch: 40,
      slab: { w: 300, d: 220, h: 8 },
      ground: [
        { kind: "water", line: [[-12, -110], [-6, -40], [-16, 30], [-8, 110]], width: 26 },   // the Grand River
        { kind: "road", line: [[46, -110], [46, 110]], width: 8 },                             // North Cedar Street
        { kind: "road", line: [[-150, 84], [150, 84]], width: 9 },                             // East Michigan Avenue
        { kind: "field", poly: [[96, -34], [128, -22], [140, 10], [128, 44], [96, 58], [64, 44], [56, 10], [64, -22]] },   // Jackson Field
        { kind: "grass", poly: [[58, -106], [146, -106], [146, -60], [58, -60]] },              // Deerpath Apartments' grounds
        { kind: "lot", poly: [[66, -87], [136, -87], [136, -79], [66, -79]] },
        { kind: "lot", poly: [[-146, -100], [-58, -100], [-58, -18], [-146, -18]] },           // the old bowling alley's lot
        { kind: "road", line: [[-138, -110], [-138, 60]], width: 8 },
      ],
      blocks: [
        { shape: "box", x: 68, z: 62, w: 12, d: 30, h: 9, rot: 45 },                           // the ballpark's stands
        { shape: "box", x: 120, z: 66, w: 40, d: 10, h: 8 },
        { shape: "box", x: -60, z: 60, w: 36, d: 26, h: 20 },
      ],
      buildings: [
        { id: "the-outfield", name: "The Outfield (ballpark apartments)", kind: "Apartments built into a ballpark",
          facts: ["84 apartments above the outfield of Jackson Field, home of the Lansing Lugnuts.", "Opened in 2016."],
          // a blank ground floor for the ballpark's own use, three floors of apartments above it
          parts: [{ shape: "box", x: 98, z: -46, w: 84, d: 13, h: F }, { shape: "box", x: 98, z: -46, w: 84, d: 13, h: 3 * F, y0: F, floors: 3 }] },
        { id: "marketplace", name: "Marketplace Apartments", kind: "4-story apartments on the Grand River",
          facts: ["158 apartments, built in two phases.", "In Lansing's Stadium District, overlooking the river trail and the Grand River."],
          parts: [{ shape: "box", x: 22, z: -40, w: 22, d: 34, h: 4 * F, floors: 4 }, { shape: "box", x: 22, z: 0, w: 22, d: 34, h: 4 * F, floors: 4 }] },
        // Deerpath is in East Lansing. It is shown here because an East Lansing pin would sit on top of the Lansing one.
        { id: "deerpath", name: "Deerpath Apartments", kind: "2-story affordable apartment community", place: "East Lansing",
          facts: ["126 apartments, built in 1979.", "A renovation of about $5 million was finished in early 2013."],
          parts: [{ shape: "box", x: 80, z: -95, w: 30, d: 9, h: 2 * F, floors: 2 }, { shape: "box", x: 122, z: -95, w: 30, d: 9, h: 2 * F, floors: 2 },
                  { shape: "box", x: 101, z: -71, w: 34, d: 9, h: 2 * F, floors: 2 }] },
        { id: "pro-gro", name: "Pro Gro growing facility", kind: "Licensed cannabis growing facility",
          facts: ["Built inside the former Pro Bowl bowling alley in Lansing."],
          parts: [{ shape: "box", x: -100, z: -62, w: 62, d: 34, h: 7.5, floors: 1 }] },
      ],
    },
    // ------------------------------------------------------------------ Novi
    {
      id: "novi", name: "Novi", lon: -83.4755, lat: 42.4806, label: "above", yaw: -32, pitch: 40,
      slab: { w: 250, d: 200, h: 8 },
      ground: [
        { kind: "lot", poly: [[-104, -84], [118, -84], [118, 92], [-104, 92]] },
        { kind: "road", line: [[-116, -100], [-116, 100]], width: 9 },                         // Novi Road
        { kind: "road", line: [[-125, -92], [125, -92]], width: 9 },                           // Twelve Mile Road
      ],
      blocks: [
        { shape: "box", x: -21, z: -18, w: 122, d: 44, h: 13 },                                // Twelve Oaks Mall (runs a little way into the store, so no two walls sit exactly on each other)
        { shape: "box", x: -84, z: 8, w: 30, d: 40, h: 15 },
        { shape: "box", x: -20, z: -57, w: 44, d: 38, h: 15 },
      ],
      buildings: [
        { id: "house-of-sport", name: "Dick's House of Sport", kind: "Sporting goods store at Twelve Oaks Mall",
          facts: ["Built in the lower level of the mall's former Sears store.", "The first House of Sport store in Michigan."],
          parts: [{ shape: "box", x: 68, z: 4, w: 60, d: 58, h: 14, floors: 2 }] },
      ],
    },
    // ------------------------------------------------------------------ Detroit
    {
      id: "detroit", name: "Detroit", lon: -83.0458, lat: 42.3314, label: "below", yaw: -30, pitch: 38,
      slab: { w: 220, d: 190, h: 8 },
      ground: [
        { kind: "road", line: [[-30, -95], [-30, 95]], width: 10 },                            // Second Avenue
        { kind: "road", line: [[-110, 40], [110, 40]], width: 8 },                             // Lothrop Road
        { kind: "road", line: [[-110, -52], [110, -52]], width: 13 },
      ],
      blocks: [
        { shape: "box", x: -68, z: -6, w: 40, d: 44, h: 60 },
        { shape: "box", x: 70, z: -4, w: 44, d: 40, h: 26 },
        { shape: "box", x: 30, z: 72, w: 60, d: 26, h: 18 },
        { shape: "box", x: -70, z: 72, w: 36, d: 26, h: 14 },
      ],
      buildings: [
        { id: "albert-kahn", name: "Albert Kahn Building", kind: "11-story Art Deco landmark, now apartments",
          facts: ["Opened in 1931 in Detroit's New Center.", "A renovation finished in 2021 turned its offices into 206 apartments."],
          parts: [{ shape: "box", x: 6, z: -4, w: 48, d: 44, h: 11 * F, floors: 11 }, { shape: "box", x: 6, z: -4, w: 38, d: 34, h: 4, y0: 11 * F }] },
      ],
    },
  ] };
})();
