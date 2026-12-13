import { Suspense } from "react";
import InformesView from "@/components/informes/InformesView";

/** Catálogo de informes de Productividad (el acceso lo da el layout de la sección). */
export default function InformesPage() {
  // useSearchParams (mes de la vista en la URL) exige un límite de Suspense
  return (
    <Suspense>
      <InformesView />
    </Suspense>
  );
}
