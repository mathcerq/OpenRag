"""Settings API — manage LLM providers and service mappings."""

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel

from dependencies import get_current_user, get_llm_config_service

router = APIRouter(prefix="/api/settings", tags=["settings"])


# -- Request models -----------------------------------------------------------

class CreateProviderRequest(BaseModel):
    name: str
    provider_type: str
    api_key: str
    default_model: str = ""


class UpdateProviderRequest(BaseModel):
    name: str | None = None
    provider_type: str | None = None
    api_key: str | None = None
    default_model: str | None = None


class SetMappingRequest(BaseModel):
    service: str
    provider_id: str | None = None
    model: str = ""


class SetImageFiltersRequest(BaseModel):
    filters: dict[str, bool]


# -- Provider endpoints -------------------------------------------------------

@router.get("/providers")
def list_providers(current_user: dict = Depends(get_current_user)):
    svc = get_llm_config_service()
    return svc.list_providers()


@router.post("/providers", status_code=201)
def create_provider(req: CreateProviderRequest, current_user: dict = Depends(get_current_user)):
    svc = get_llm_config_service()
    provider = svc.create_provider(
        name=req.name,
        provider_type=req.provider_type,
        api_key=req.api_key,
        default_model=req.default_model,
    )
    return provider.to_dict(mask_key=True)


@router.put("/providers/{provider_id}")
def update_provider(provider_id: str, req: UpdateProviderRequest, current_user: dict = Depends(get_current_user)):
    svc = get_llm_config_service()
    provider = svc.update_provider(provider_id, **req.model_dump(exclude_none=True))
    if not provider:
        raise HTTPException(status_code=404, detail="Provider nao encontrado")
    return provider.to_dict(mask_key=True)


@router.delete("/providers/{provider_id}")
def delete_provider(provider_id: str, current_user: dict = Depends(get_current_user)):
    svc = get_llm_config_service()
    if not svc.delete_provider(provider_id):
        raise HTTPException(status_code=404, detail="Provider nao encontrado")
    return {"deleted": True}


# -- Service mapping endpoints ------------------------------------------------

@router.get("/mappings")
def get_mappings(current_user: dict = Depends(get_current_user)):
    svc = get_llm_config_service()
    return svc.get_mappings()


@router.put("/mappings")
def set_mapping(req: SetMappingRequest, current_user: dict = Depends(get_current_user)):
    svc = get_llm_config_service()
    result = svc.set_mapping(req.service, req.provider_id, req.model)
    if result is None:
        raise HTTPException(status_code=400, detail="Servico ou provider invalido")
    return result


# -- Reference data -----------------------------------------------------------

@router.get("/provider-types")
def get_provider_types(current_user: dict = Depends(get_current_user)):
    svc = get_llm_config_service()
    return svc.provider_types()


@router.get("/service-types")
def get_service_types(current_user: dict = Depends(get_current_user)):
    svc = get_llm_config_service()
    return svc.service_types()


# -- Image filter endpoints ---------------------------------------------------

@router.get("/image-filters")
def get_image_filters(current_user: dict = Depends(get_current_user)):
    svc = get_llm_config_service()
    return svc.get_image_filters()


@router.put("/image-filters")
def set_image_filters(req: SetImageFiltersRequest, current_user: dict = Depends(get_current_user)):
    svc = get_llm_config_service()
    return svc.set_image_filters(req.filters)
