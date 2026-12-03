OK : pourquoi après import de l'excell à propos des ménages, "[PHAOS][FOYER AMELIORE]COMMUNE_ ANKILIZATO.xlsx
* les données ne sont même pas extraits et ne sont même pas affichés au front dans la section ménages?

[] on a oublié de configurer le login dans le mobile pour le responsable entreprise, les agents terrains (PHAOS/distributeurs, revendeur) et le responsable produit/stock et comme on a deja vu dans le workflow seule l'agent terrain enregistre le mouvement de chaque produit et à chaque validation de formulaire, le statut du qrcode/produit ou ce qui est lié à cela changera automatiquement

* pour le responsable entreprise, il peur seulement scanner le qr code du produit et afficher le fiche produit venant de dolibarr sur sonr ecran ou faire la recherche par numéro de série par lui même et afficher le  fiche produit fournit par dolibarr

* pour le responsable produit/stock : l'inventaire lors du transfert seulement

[] Les données de ménages importés dans le plateforme est rattaché à la distribution, Une distribution est rattaché à un projet, un projet est rattaché à un ministère ou bailleur donc pour la création du compte ministère/bailleur, il doit y figurer le projet qui est rattaché au ministère/baiklleur pour voir quels sont les projets financés par ce ministère/bailleur, les régions rattachés à ce projet et automatiquement à chaque importation de données des ménages
* Créer une entité projet : id, titre, description, régions (24 régions de madagascar à figurer en case à cocher), id ministère, nom ministère, id distribution, date de distribution prévu
* Les champs de création de compte du ministère et du bailleur (dépend de dolibarr comme on a déjà prévu) mais on doit y ajouter juste l'id du projet (car un ministère peut avoir plusieurs projets rattachés à lui) par lequel il est rattaché et automatiquement ça affichera les région concernés et puis la validaiton du formulaire par le Superadmin