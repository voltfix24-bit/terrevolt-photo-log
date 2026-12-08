import { CaseQueryClient } from "@/lib/case-queries";
import { QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Route, Routes } from "react-router-dom";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { SharePointSleutelBanner } from "@/components/SharePointSleutelBanner";
import { BeheerStatus } from "@/components/BeheerStatus";
import AppHeader from "@/components/AppHeader";
import Index from "./pages/Index";
import NewStation from "./pages/NewStation";
import Instellingen from "./pages/Instellingen";
import CategorieenBeheren from "./pages/CategorieenBeheren";
import Beoordelen from "./pages/Beoordelen";
import Cases from "./pages/Cases";
import NotFound from "./pages/NotFound";
import { BeoordelenSleutelRoute, CasesSleutelRoute, KorteLink, OpdrachtgeverRoute, StationsRoute } from "./pages/UrlRoutes";
import { useInstellingen } from "@/hooks/use-theme";
import { useOnline } from "@/hooks/use-online";
import { syncPendingPhotos, SYNC_RESULTAAT_EVENT } from "@/lib/sync-service";
import { OPSLAG_GEBLOKKEERD_EVENT } from "@/lib/offline-queue";
import { getQueueCount } from "@/lib/offline-queue";
import { luisterFotoHerstel } from "@/lib/foto-herstel";
import { verstuurNotities, verstuurNotitiesNaBeheer } from "@/lib/notities";
import { toast } from "sonner";
import { useEffect } from "react";

const queryClient = new CaseQueryClient();

function AppContent() {
  useInstellingen();
  const isOnline = useOnline();

  useEffect(() => {
    // Iedere bevestigde upload vernieuwt direct het werkelijk getroffen station (ook als de sync elders startte).
    let stationsTimer: ReturnType<typeof setTimeout> | undefined;
    const resultaat = (e: Event) => {
      const stationId = (e as CustomEvent<{ stationId: string }>).detail?.stationId;
      if (!stationId) return;
      void queryClient.invalidateQueries({ queryKey: ["fotos", stationId] });
      void queryClient.invalidateQueries({ queryKey: ["categorie-skips", stationId] });
      if (stationsTimer) clearTimeout(stationsTimer);
      stationsTimer = setTimeout(() => void queryClient.invalidateQueries({ queryKey: ["stations"] }), 400);
    };
    const geblokkeerd = (e: Event) => {
      if ((e as CustomEvent<{ geblokkeerd: boolean }>).detail?.geblokkeerd) toast.error("Foto-opslag wacht op een ander geopend tabblad van deze app. Sluit dat tabblad; je foto's blijven bewaard en gaan daarna vanzelf verder.", { id: "opslag-geblokkeerd", duration: Infinity });
      else toast.dismiss("opslag-geblokkeerd");
    };
    window.addEventListener(SYNC_RESULTAAT_EVENT, resultaat);
    window.addEventListener(OPSLAG_GEBLOKKEERD_EVENT, geblokkeerd);
    return () => { window.removeEventListener(SYNC_RESULTAAT_EVENT, resultaat); window.removeEventListener(OPSLAG_GEBLOKKEERD_EVENT, geblokkeerd); if (stationsTimer) clearTimeout(stationsTimer); };
  }, []);

  useEffect(() => {
    const herstel = () => {
      void verstuurNotitiesNaBeheer().then(n => {
        if (n > 0) {
          queryClient.invalidateQueries({ queryKey: ["opmerkingen"] });
          queryClient.invalidateQueries({ queryKey: ["opmerking"] });
        }
      }).catch(() => toast.error("Notities blijven lokaal bewaard — probeer opnieuw"));
      // Na ontgrendelen dezelfde bewaarde foto's hervatten; nooit een PIN-vraag vanuit achtergrondwerk.
      void syncPendingPhotos().then(({ gelukt }) => {
        if (gelukt > 0) { queryClient.invalidateQueries({ queryKey: ["fotos"] }); queryClient.invalidateQueries({ queryKey: ["stations"] }); queryClient.invalidateQueries({ queryKey: ["categorie-skips"] }); }
      }).catch(() => undefined);
    };
    window.addEventListener("beheer-veranderd", herstel);
    return () => window.removeEventListener("beheer-veranderd", herstel);
  }, []);

  useEffect(() => {
    if (!isOnline) return;
    const hervat = () => {
      verstuurNotities().then(n => {
        if (n > 0) {
          queryClient.invalidateQueries({ queryKey: ["opmerkingen"] });
          queryClient.invalidateQueries({ queryKey: ["opmerking"] });
        }
      }).catch(e => toast.error(e instanceof Error ? e.message : "Notities nog niet verstuurd — probeer opnieuw"));
      getQueueCount().then(count => {
        if (count > 0) {
          toast.loading(`Verbinding hersteld — ${count} foto's uploaden...`, { id: 'sync-toast' });
          syncPendingPhotos((done, total) => {
            toast.loading(`${done}/${total} foto's uploaden...`, { id: 'sync-toast' });
          }).then(({ gelukt, mislukt }) => {
            if (gelukt > 0) {
              queryClient.invalidateQueries({ queryKey: ["fotos"] });
              queryClient.invalidateQueries({ queryKey: ["stations"] });
              queryClient.invalidateQueries({ queryKey: ["categorie-skips"] });
            }
            if (mislukt > 0) {
              toast.error(`${mislukt} foto${mislukt > 1 ? "'s" : ""} nog niet geüpload${gelukt ? ` (${gelukt} wel)` : ""} — blijft bewaard en wordt later opnieuw geprobeerd`, { id: 'sync-toast', duration: 8000 });
            } else if (gelukt > 0) {
              toast.success(`${gelukt} foto's gesynchroniseerd ✓`, { id: 'sync-toast' });
            } else {
              toast.dismiss('sync-toast');
            }
          }).catch(() => toast.error("Foto's nog niet verstuurd — lokaal bewaarde foto's blijven in de wachtrij", { id: 'sync-toast' }));
        }
      }).catch(() => toast.error("Fotowachtrij kan niet worden gelezen — controleer de opslag van dit apparaat"));
    };
    return luisterFotoHerstel(hervat);
  }, [isOnline]);

  return (
    <>
      <SharePointSleutelBanner />
      <AppHeader />
      <BeheerStatus />
      <Routes>
        <Route path="/" element={<Index />} />
        <Route path="/stations/new" element={<NewStation />} />
        <Route path="/stations/:key/*" element={<StationsRoute />} />
        <Route path="/beoordelen" element={<Beoordelen />} />
        <Route path="/beoordelen/:key" element={<BeoordelenSleutelRoute />} />
        <Route path="/instellingen" element={<Instellingen />} />
        <Route path="/instellingen/categorieen" element={<CategorieenBeheren />} />
        <Route path="/cases" element={<Cases />} />
        <Route path="/cases/:key" element={<CasesSleutelRoute />} />
        <Route path="/c/:nr" element={<KorteLink />} />
        {/* Leesbare urls zoals de SharePoint-mappen; vaste routes hierboven gaan voor */}
        <Route path="/:og" element={<OpdrachtgeverRoute />} />
        <Route path="/:og/:jaar" element={<OpdrachtgeverRoute />} />
        <Route path="/:og/:jaar/:case/*" element={<OpdrachtgeverRoute />} />
        <Route path="*" element={<NotFound />} />
      </Routes>
    </>
  );
}

const App = () => (
  <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      <Sonner />
      <BrowserRouter>
        <AppContent />
      </BrowserRouter>
    </TooltipProvider>
  </QueryClientProvider>
);

export default App;
