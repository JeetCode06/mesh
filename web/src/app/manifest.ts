import type { MetadataRoute } from "next";

/** Lets people add Mesh to their home screen (needed for notifications on iPhone). */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Mesh",
    short_name: "Mesh",
    description: "Clubs, events and registrations for your college.",
    start_url: "/",
    display: "standalone",
    background_color: "#0B1C30",
    theme_color: "#0B1C30",
    icons: [{ src: "/icon-192.png", sizes: "192x192", type: "image/png" }],
  };
}
