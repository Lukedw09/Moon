export interface Explanation {
  title: string;
  body: string;
}

function observerPhrase(placeLabel: string): string {
  if (placeLabel === 'Los Angeles') {
    return 'Los Angeles, the stand-in used until this browser shares a location';
  }
  if (placeLabel === 'Your location') {
    return 'your location, which stays on this device and is never sent anywhere';
  }
  return `${placeLabel}, which stays on this device`;
}

export function explanation(id: string, placeLabel: string): Explanation {
  const where = observerPhrase(placeLabel);
  const texts: Record<string, Explanation> = {
    time: {
      title: 'Time',
      body: 'The moment these numbers describe, in your local timezone. The dimmer line under it is Universal Time, the same clock everywhere on Earth, also called UTC. While the view is live, this is the current time and the Moon keeps moving. Drag the slider, or step by an hour or a day, to look at another moment. Now jumps back to the present.',
    },
    phase: {
      title: 'Phase name',
      body: 'The usual name for this part of the lunar cycle. After new moon the lit portion grows (waxing) through first quarter to full moon, then shrinks (waning) through last quarter back to new. A quarter moon is half lit. The name stays on the quarter for about half a day on either side of the exact instant.',
    },
    illumination: {
      title: 'Illumination',
      body: 'How much of the Moon’s disk is lit by the Sun, as seen from Earth. 0% is new moon, when the Moon is between Earth and Sun. 100% is full moon, when Earth is between the Moon and the Sun. A thin crescent is only a few percent.',
    },
    age: {
      title: 'Moon age',
      body: 'How long it has been since the last new moon. The Moon takes about 29.5 days to go from one new moon to the next. Age is counted in days, hours, and minutes.',
    },
    altitude: {
      title: 'Altitude',
      body: `How high the Moon is above the horizon at ${where}. 0° is on the horizon and 90° is straight overhead. A negative altitude means the Moon is below the horizon, so you cannot see it right now. Face the compass direction, then look up to this angle.`,
    },
    azimuth: {
      title: 'Azimuth',
      body: `The compass direction of the Moon at ${where}. 0° is north, 90° is east, 180° is south, and 270° is west. The letters are the same direction written out, so SW means southwest. Turn to face that way, then use the altitude to judge how far up to look.`,
    },
    moonrise: {
      title: 'Moonrise',
      body: `The next time the top of the Moon will appear above the horizon at ${where}, in your local timezone. Rise times already include the Moon’s apparent size and a typical amount of atmospheric refraction, which lifts objects slightly when they are near the horizon. Near the poles the Moon can stay up, or stay down, for days at a time.`,
    },
    transit: {
      title: 'Transit',
      body: `The next time the Moon crosses your local meridian at ${where}: the north–south line overhead. That is when it stands highest in the sky for this pass. The time is in your local timezone.`,
    },
    moonset: {
      title: 'Moonset',
      body: `The next time the top of the Moon will drop below the horizon at ${where}, in your local timezone. The Moon rises and sets nearly an hour later each day, so moonset is often on the following morning.`,
    },
    diameter: {
      title: 'Apparent diameter',
      body: 'How wide the Moon looks on the sky, in arcseconds. One arcsecond is 1/3600 of a degree. The Moon is usually near 1860 arcseconds, about half a degree, roughly the width of your little finger held at arm’s length. It looks a little larger near perigee and a little smaller near apogee. This value is as seen from the center of the Earth.',
    },
    distance: {
      title: 'Distance',
      body: 'The distance from the center of the Earth to the center of the Moon. An Earth diameter here is 12,742 km. The Moon stays between about 28 and 32 Earth diameters away. The low end is perigee, a closer and slightly larger Moon. The high end is apogee. The bar across the view uses this same center-to-center distance.',
    },
    j2000: {
      title: 'J2000 position',
      body: 'Where the Moon sits against the stars in the J2000 frame, the standard sky chart for the year 2000. Right ascension is like longitude on the sky and is measured in hours from 0 to 24. Declination is like latitude, north or south of the celestial equator. These are geocentric coordinates: as seen from the center of the Earth.',
    },
    subsolar: {
      title: 'Sub-solar point',
      body: 'The spot on the Moon where the Sun is straight overhead. It is local noon there, and it is the middle of the brightly lit half. The yellow mark on the small globe is this point. On a thin crescent it sits near the bright limb or just out of sight on the far side.',
    },
    subearth: {
      title: 'Sub-Earth point and libration',
      body: 'The spot on the Moon that is facing the center of the Earth right now. Its latitude and longitude are the optical libration. They wander by several degrees over a month because the Moon’s orbit is slightly stretched and tilted, and because the Moon’s rotation is steady while its orbital speed is not. That wobble lets us see a little around the edges. The blue mark on the small globe is this point, which is the center of the disk.',
    },
    pole: {
      title: 'Pole position angle',
      body: 'Which way lunar north is tilted on the sky. 0° means the Moon’s north pole points straight at celestial north. The angle grows from north toward the east. In this view, east is to the left, so an angle just under 360° tips the pole a little to the right. The purple tick on the small dial marks the same angle.',
    },
    next: {
      title: 'Upcoming phases',
      body: 'The next new moon, first quarter, full moon, and last quarter. Each time is in your local timezone, with Universal Time on the line below. New moon is the start of the cycle. First quarter is half lit and growing. Full moon is fully lit. Last quarter is half lit and shrinking. These are the instants of the phase, not the whole day.',
    },
    eclipse: {
      title: 'Eclipse',
      body: `What the shadow is doing at this moment. A lunar eclipse is the Moon passing through Earth’s shadow: penumbral is a soft dimming, partial is a curved bite of the umbra, and total is the coppery Moon once it is fully inside. A solar eclipse is the Moon crossing the Sun as seen from ${where}. The overlap is the real one for this place: outside the path of totality the Sun stays a crescent, and the corona appears only when the Moon’s disk actually covers the Sun. If the Moon or the Sun is below the horizon, the line says so. Watch peak under Eclipses jumps the clock to the middle of the next one.`,
    },
  };
  return texts[id] ?? { title: 'Moon', body: 'A measured property of the Moon at the selected time.' };
}
