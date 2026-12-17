// Buscador de personas del sitio (para asignar responsable o gerente).
import { useMemo, useState } from 'react'
import { IonSearchbar, IonList, IonItem, IonLabel, IonChip, IonIcon } from '@ionic/react'
import { closeCircle, personCircleOutline } from 'ionicons/icons'
import type { Usuario } from '../repos/modelos'

export default function SelectorUsuario({ etiqueta, usuarios, valor, alCambiar }: { etiqueta: string; usuarios: Usuario[]; valor: Usuario | null; alCambiar: (u: Usuario | null) => void }) {
  const [texto, setTexto] = useState('')
  const opciones = useMemo(() => {
    const t = texto.toLowerCase().trim()
    return t.length < 2 ? [] : usuarios.filter((u) => `${u.nombre} ${u.email}`.toLowerCase().includes(t)).slice(0, 8)
  }, [texto, usuarios])

  return (
    <div style={{ marginBottom: 12 }}>
      <div className="campo-ro"><span className="etiqueta">{etiqueta}</span></div>
      {valor ? (
        <IonChip onClick={() => alCambiar(null)}>
          <IonIcon icon={personCircleOutline} /><IonLabel>{valor.nombre}</IonLabel><IonIcon icon={closeCircle} />
        </IonChip>
      ) : (
        <>
          <IonSearchbar value={texto} onIonInput={(e) => setTexto(e.detail.value || '')} placeholder="Escribe al menos 2 letras" />
          <IonList>
            {opciones.map((u) => (
              <IonItem key={u.id} button onClick={() => { alCambiar(u); setTexto('') }}>
                <IonLabel><h3>{u.nombre}</h3><p>{u.email || u.upn}</p></IonLabel>
              </IonItem>
            ))}
          </IonList>
        </>
      )}
    </div>
  )
}
