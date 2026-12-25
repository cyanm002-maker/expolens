import superEarth from "../assets/planet-super-earth.jpg";
import iceGiant from "../assets/planet-ice-giant.jpg";
import gasGiant from "../assets/planet-gas-giant.jpg";
import hotJupiter from "../assets/planet-hot-jupiter.jpg";
import rocky from "../assets/planet-rocky.jpg";
import heroWorld from "../assets/hero-world.jpg";
import starPhotosphere from "../assets/star-photosphere.jpg";
import observatory from "../assets/observatory.jpg";
import nebula from "../assets/nebula.jpg";

export const PLANET_IMAGES = {
  "super-earth": superEarth,
  "ice-giant": iceGiant,
  "gas-giant": gasGiant,
  "hot-jupiter": hotJupiter,
  rocky,
  ocean: heroWorld,
} as const;

export type PlanetImageKey = keyof typeof PLANET_IMAGES;

export const IMAGES = {
  heroWorld,
  starPhotosphere,
  observatory,
  nebula,
};
