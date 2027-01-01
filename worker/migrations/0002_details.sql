ALTER TABLE events ADD COLUMN view TEXT;            -- uma página aberta; liga a saída à visita
ALTER TABLE events ADD COLUMN session TEXT;         -- some ao fechar a aba
ALTER TABLE events ADD COLUMN visitor TEXT;         -- fica no navegador
ALTER TABLE events ADD COLUMN visit_number INTEGER; -- 1 = primeira visita
ALTER TABLE events ADD COLUMN seconds INTEGER;      -- tempo com a aba visível
ALTER TABLE events ADD COLUMN scroll INTEGER;       -- % da página vista
ALTER TABLE events ADD COLUMN utm_content TEXT;
ALTER TABLE events ADD COLUMN ad_click TEXT;        -- 'meta' ou 'google', sem o código do clique
ALTER TABLE events ADD COLUMN referrer_url TEXT;    -- sem parâmetros
ALTER TABLE events ADD COLUMN language TEXT;
ALTER TABLE events ADD COLUMN timezone TEXT;
ALTER TABLE events ADD COLUMN browser_version TEXT;
ALTER TABLE events ADD COLUMN os_version TEXT;
ALTER TABLE events ADD COLUMN model TEXT;
ALTER TABLE events ADD COLUMN screen TEXT;
ALTER TABLE events ADD COLUMN theme TEXT;
ALTER TABLE events ADD COLUMN webdriver INTEGER;    -- navegador automatizado
ALTER TABLE events ADD COLUMN asn INTEGER;          -- número da rede
ALTER TABLE events ADD COLUMN postal_code TEXT;
ALTER TABLE events ADD COLUMN latitude REAL;
ALTER TABLE events ADD COLUMN longitude REAL;
ALTER TABLE events ADD COLUMN load_ms INTEGER;
ALTER TABLE events ADD COLUMN error TEXT;
