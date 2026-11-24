-- =====================================================================
--  Atualização 004: controle de VPN instalada nos equipamentos.
--  A categoria ganha a opção "Usa VPN" (já marcada em celulares e
--  notebooks) e o equipamento ganha o campo "VPN instalada" (Sim/Não).
--    npm run migrar4:local
--    npm run migrar4:remoto
-- =====================================================================
ALTER TABLE categorias ADD COLUMN usa_vpn INTEGER NOT NULL DEFAULT 0 CHECK (usa_vpn IN (0,1));
ALTER TABLE equipamentos ADD COLUMN vpn_instalada INTEGER CHECK (vpn_instalada IS NULL OR vpn_instalada IN (0,1));

UPDATE categorias SET usa_vpn = 1
 WHERE nome LIKE 'Celular%' OR nome LIKE 'Notebook%';

-- Equipamentos já cadastrados nessas categorias começam como "Não instalada"
UPDATE equipamentos SET vpn_instalada = 0
 WHERE categoria_id IN (SELECT id FROM categorias WHERE usa_vpn = 1);
