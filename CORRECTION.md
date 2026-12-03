OK : pourquoi après import de l'excell à propos des ménages, "[PHAOS][FOYER AMELIORE]COMMUNE_ ANKILIZATO.xlsx
* les données ne sont même pas extraits et ne sont même pas affichés au front dans la section ménages?

[] on a oublié de configurer le login dans le mobile pour le responsable entreprise, les agents terrains (PHAOS/distributeurs, revendeur) et le responsable produit/stock et comme on a deja vu dans le workflow seule l'agent terrain enregistre le mouvement de chaque produit et à chaque validation de formulaire, le statut du qrcode/produit ou ce qui est lié à cela changera automatiquement

* pour le responsable entreprise, il peur seulement scanner le qr code du produit et afficher le fiche produit venant de dolibarr sur sonr ecran ou faire la recherche par numéro de série par lui même et afficher le  fiche produit fournit par dolibarr

* pour le responsable produit/stock : l'inventaire lors du transfert seulement

[] petite correction : c'est pas que le bailleur et le ministère ont la même fonctionnalité que on va mettre dans le formulaire de création de projet les deux

* bon voilà ce qu'on va faire, on va créer une autre instance d'import et c'est un import de client (bailleur ou ministère) et auto ils auront un id unique à référencé apres l'importation des données des clients, ces ids là seront donnés auto par dolibarr car on va synchroniser ces données vers dolibarr tou en l'enregistrant dans le SYSTEME (plateforme)
- il doit y avoir une section bailleurs / minitères dans le sidebar et on peut y voir la liste et y a un filtre bailleur ou ministère ou tout
- ceci est efficace pour rattacher le projet à ce ministère par l'id du ministère
- dans les composants ou champs du ministères et du bailleur, on va mettre le nom_projet et régions libres au début d'abord car une fois apres avoir créé le projet et puis rattaché l'id du ministère, des la validation de ce formulaire de création de projet
- une fois synchronisé vers dolibarr cet ajout auto de l'id du projet avec les régions rattachés à ce projet vers dolibarr, SYSTEME va récupérer  et ajouter dans la colonne du tableau d'excell auto le contenu de  le nom du projet et la description et les régions rattachés à ce projet tout ça à prtir de l'id du projet (s'y en a plusieurs projets donc on affichera tout dans la colonne nom_projets et dans la colonne régions concernés toutes les régions concernés)
- ce qu'on verra dans la section du ministère/bailleur dans le sidebar du coup c'est  : id_ministère, nom responsable, contact, adresse, email, nom_projet, régions concernés
- donc on va supprimer le formulaire de rattachement du ministère vers le projet là et on va le remplacer par une liste déroulante et ca affichera  le nom avec id de tous les ministères avec bailleurs dans la base de données et on sélectionne juste
- on supprime le formulaire de création du compte du ministère et du bailleur mais dans la section ministère/bailleur y a un bouton générer mot de passe en masse et puis une fois le mot de passe généré en masse (ce sera automatiquement affiché dans la base de données)
- juste apres la génération de mot de passe de chacun des ministères et bailleurs, le mail sera également envoyé par un sendermail que j'ai déjà configuré dans le dossier modules/mails donc il faut encore configurer ceci pour que ca soit bien compatible au code et enr elation avec userservice etc....
- considérer cet import comme toujours une création de compte du coté du ministère et des bailleurs car apres on suivre leur abonnement et activer leur compte


[] Les données de ménages importés dans le plateforme est rattaché à la distribution, Une distribution est rattaché à un projet, un projet est rattaché à un ministère ou bailleur donc pour la création du compte ministère/bailleur, il doit y figurer le projet qui est rattaché au ministère/baiklleur pour voir quels sont les projets financés par ce ministère/bailleur, les régions rattachés à ce projet et automatiquement à chaque importation de données des ménages
* Créer une entité projet : id, titre, description, régions (24 régions de madagascar à figurer en case à cocher), id ministère, nom ministère, id distribution, date de distribution prévu
* Les champs de création de compte du ministère et du bailleur (dépend de dolibarr comme on a déjà prévu) mais on doit y ajouter juste l'id du projet (car un ministère peut avoir plusieurs projets rattachés à lui) par lequel il est rattaché et automatiquement ça affichera les région concernés et puis la validaiton du formulaire par le Superadmin